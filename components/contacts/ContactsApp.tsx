"use client"

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react"
import {
  ArrowLeft,
  LayoutDashboard,
  HelpCircle,
  Plus,
  Search,
  Star,
  Phone,
  MessageSquare,
  Mail,
  MapPin,
  Globe,
  Upload,
  GitMerge,
  Tag,
  Trash2,
  Printer,
  Pencil,
  RotateCcw,
  X,
  Building2,
  User,
  CheckSquare,
  Square,
  Cake,
  LayoutGrid,
  List,
  Table2,
  FilterX,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import {
  bulkCategorize,
  bulkFavorite,
  clearContactsCaches,
  createCategory,
  createContact,
  deleteCategory,
  emptyTrash,
  fetchContactPhotosBatch,
  getAZLetterFromKey,
  getContactDetail,
  getEffectiveContactSortKey,
  getTrashCount,
  listAllContactsLight,
  listCategories,
  permanentDeleteContacts,
  pruneExpiredTrash,
  renameCategory,
  restoreContacts,
  softDeleteContacts,
  toggleFavorite,
  updateContact,
  type ContactLightIndexItem,
} from "@/lib/contacts-service"
import {
  formatAddressOneLine,
  formatBirthdayDisplay,
  getVisibleOtherDates,
  type ContactCategory,
  type ContactDraft,
  type ContactFull,
  type ContactSortBy,
  type ContactType,
} from "@/lib/contacts-types"
import ContactFormModal from "./ContactFormModal"
import ContactsImportExportModal from "./ContactsImportExportModal"
import ContactsDuplicatesModal from "./ContactsDuplicatesModal"

interface ContactsAppProps {
  onBack?: () => void
  onOpenHelp?: (topicId?: string) => void
  setActivePage?: (page: string) => void
}

type ContactViewMode = "cards" | "compact" | "table"

type SortPresetKey =
  | "first_asc"
  | "first_desc"
  | "last_asc"
  | "last_desc"
  | "company_asc"
  | "category_asc"
  | "newest"
  | "updated"
  | "oldest"

const SORT_PRESETS: Record<SortPresetKey, { label: string; sortBy: ContactSortBy; sortDir: "asc" | "desc" }> = {
  first_asc: { label: "First name (A–Z)", sortBy: "first_name", sortDir: "asc" },
  first_desc: { label: "First name (Z–A)", sortBy: "first_name", sortDir: "desc" },
  last_asc: { label: "Last name (A–Z)", sortBy: "last_name", sortDir: "asc" },
  last_desc: { label: "Last name (Z–A)", sortBy: "last_name", sortDir: "desc" },
  company_asc: { label: "Company (A–Z)", sortBy: "company", sortDir: "asc" },
  category_asc: { label: "Category (A–Z)", sortBy: "category", sortDir: "asc" },
  newest: { label: "Recently added", sortBy: "created_at", sortDir: "desc" },
  updated: { label: "Recently updated", sortBy: "updated_at", sortDir: "desc" },
  oldest: { label: "Oldest", sortBy: "created_at", sortDir: "asc" },
}

const VIEW_MODE_STORAGE_KEY = "slh_contacts_view_mode_v1"
const ALPHABET_ASC = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")]
const ALPHABET_DESC = [..."ZYXWVUTSRQPONMLKJIHGFEDCBA".split(""), "#"]

function initialsOf(name?: string | null): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function mapsUrlFor(addr: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`
}

export default function ContactsApp({ onBack, onOpenHelp, setActivePage }: ContactsAppProps) {
  const { user } = useAuth()
  const userId = user?.id || ""

  // View mode (remembered per user, read in useEffect)
  const [viewMode, setViewMode] = useState<ContactViewMode>("compact")

  // All light contacts for current view (loaded once per session, NO photos in list query)
  const [allItems, setAllItems] = useState<ContactLightIndexItem[]>([])
  const [photoMap, setPhotoMap] = useState<Record<string, string | null>>({})
  const [trashCount, setTrashCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState<ContactCategory[]>([])

  // Search, sort, filters (instant in-memory over cached light list — zero extra queries!)
  const [searchInput, setSearchInput] = useState("")
  const [sortPreset, setSortPreset] = useState<SortPresetKey>("first_asc")
  const [typeFilter, setTypeFilter] = useState<"all" | ContactType>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [hasPhone, setHasPhone] = useState(false)
  const [hasEmail, setHasEmail] = useState(false)
  const [hasAddress, setHasAddress] = useState(false)
  const [hasBirthday, setHasBirthday] = useState(false)
  const [trashView, setTrashView] = useState(false)

  // Selection & modals
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkCatId, setBulkCatId] = useState("")
  const [activeContact, setActiveContact] = useState<ContactFull | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [editingContact, setEditingContact] = useState<ContactFull | null>(null)
  const [ioOpen, setIoOpen] = useState(false)
  const [ioTab, setIoTab] = useState<"import" | "export">("import")
  const [dupsOpen, setDupsOpen] = useState(false)
  const [catsOpen, setCatsOpen] = useState(false)

  // Categories modal state
  const [newCatInput, setNewCatInput] = useState("")
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null)
  const [renamingCatText, setRenamingCatText] = useState("")

  // Print target
  const [printMode, setPrintMode] = useState<"list" | "single">("list")

  // A–Z bar & sticky header refs
  const [isDraggingAZ, setIsDraggingAZ] = useState(false)
  const [activeAZLetter, setActiveAZLetter] = useState<string | null>(null)
  const isDraggingAZRef = useRef(false)
  const activeAZLetterRef = useRef<string | null>(null)
  const azBubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const azSidebarRef = useRef<HTMLDivElement>(null)
  const stickyHeaderRef = useRef<HTMLDivElement>(null)
  const listRootRef = useRef<HTMLDivElement>(null)

  // Lazy visible-row photo loader refs
  const pendingPhotoIdsRef = useRef<Set<string>>(new Set())
  const requestedPhotoIdsRef = useRef<Set<string>>(new Set())
  const photoFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { sortBy, sortDir } = SORT_PRESETS[sortPreset]
  const alphabet = sortDir === "desc" ? ALPHABET_DESC : ALPHABET_ASC

  // Load persisted viewMode in useEffect (hydration-safe)
  useEffect(() => {
    const saved = getActiveLocalItem(VIEW_MODE_STORAGE_KEY)
    if (saved === "cards" || saved === "compact" || saved === "table") {
      setViewMode(saved)
    }
  }, [userId])

  const changeViewMode = (next: ContactViewMode) => {
    setViewMode(next)
    setActiveLocalItem(VIEW_MODE_STORAGE_KEY, next)
  }

  // Clear caches if user changes
  useEffect(() => {
    requestedPhotoIdsRef.current.clear()
    pendingPhotoIdsRef.current.clear()
    setPhotoMap({})
    return () => {
      if (userId) clearContactsCaches(userId)
    }
  }, [userId])

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  )

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      typeFilter !== "all" ||
      categoryFilter !== "all" ||
      favoritesOnly ||
      hasPhone ||
      hasEmail ||
      hasAddress ||
      hasBirthday
  )

  const clearAllFilters = () => {
    setSearchInput("")
    setTypeFilter("all")
    setCategoryFilter("all")
    setFavoritesOnly(false)
    setHasPhone(false)
    setHasEmail(false)
    setHasAddress(false)
    setHasBirthday(false)
  }

  const loadCategoriesAndTrash = useCallback(async () => {
    if (!userId) return
    try {
      const [cats, tCount] = await Promise.all([
        listCategories(userId),
        getTrashCount(userId),
      ])
      setCategories(cats)
      setTrashCount(tCount)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load categories")
    }
  }, [userId])

  const loadAllContacts = useCallback(
    async (force = false) => {
      if (!userId) return
      setLoading(true)
      try {
        const list = await listAllContactsLight(userId, trashView, force)
        setAllItems(list)
        // Seed photoMap with any already-cached photos
        setPhotoMap((prev) => {
          const next = { ...prev }
          for (const c of list) {
            if (c.photo_thumb) next[c.id] = c.photo_thumb
          }
          return next
        })
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to load contacts")
      } finally {
        setLoading(false)
      }
    },
    [userId, trashView]
  )

  useEffect(() => {
    loadCategoriesAndTrash()
  }, [loadCategoriesAndTrash])

  useEffect(() => {
    loadAllContacts(false)
  }, [loadAllContacts])

  // Prune >30d expired Trash when opening Trash view
  useEffect(() => {
    if (!userId || !trashView) return
    pruneExpiredTrash(userId).then((pruned) => {
      if (pruned > 0) {
        toast.info(`Removed ${pruned} expired item${pruned === 1 ? "" : "s"} from Trash (older than 30 days).`)
        loadAllContacts(true)
        loadCategoriesAndTrash()
      }
    })
  }, [userId, trashView, loadAllContacts, loadCategoriesAndTrash])

  // Instant in-memory filtering & sorting across ALL contacts
  const displayedItems = useMemo(() => {
    const q = searchInput.trim().toLowerCase()
    const filtered = allItems.filter((c) => {
      if (typeFilter !== "all" && c.contact_type !== typeFilter) return false
      if (favoritesOnly && !c.is_favorite) return false
      if (hasPhone && !c.primary_phone) return false
      if (hasEmail && !c.primary_email) return false
      if (hasAddress && !c.has_address) return false
      if (hasBirthday && !c.has_birthday) return false
      if (categoryFilter === "uncategorized") {
        if (c.category_ids.length > 0) return false
      } else if (categoryFilter !== "all") {
        if (!c.category_ids.includes(categoryFilter)) return false
      }
      if (q && !c.search_text.includes(q)) return false
      return true
    })

    const ascending = sortDir === "asc"
    const sorted = [...filtered]

    if (sortBy === "category") {
      const catNameById = new Map(categories.map((c) => [c.id, c.name.toLowerCase()]))
      const getPrimaryCat = (ids: string[]) => {
        const names = ids
          .map((id) => catNameById.get(id))
          .filter((n): n is string => Boolean(n))
          .sort()
        return names[0] || "\uffff"
      }
      sorted.sort((a, b) => {
        const cmp = getPrimaryCat(a.category_ids).localeCompare(getPrimaryCat(b.category_ids), undefined, {
          sensitivity: "base",
        })
        if (cmp !== 0) return ascending ? cmp : -cmp
        return (a.display_name || "").localeCompare(b.display_name || "", undefined, { sensitivity: "base" })
      })
    } else if (sortBy === "created_at" || sortBy === "updated_at") {
      sorted.sort((a, b) => {
        const ta = new Date(a[sortBy] || 0).getTime()
        const tb = new Date(b[sortBy] || 0).getTime()
        return ascending ? ta - tb : tb - ta
      })
    } else {
      const mode = sortBy
      sorted.sort((a, b) => {
        const ka = getEffectiveContactSortKey(a, mode)
        const kb = getEffectiveContactSortKey(b, mode)
        if (!ka && !kb) {
          return (a.display_name || "").localeCompare(b.display_name || "", undefined, { sensitivity: "base" })
        }
        if (!ka) return 1
        if (!kb) return -1
        const cmp = ka.localeCompare(kb, undefined, { sensitivity: "base" })
        if (cmp !== 0) return ascending ? cmp : -cmp
        return (a.display_name || "").localeCompare(b.display_name || "", undefined, { sensitivity: "base" })
      })
    }

    return sorted
  }, [
    allItems,
    searchInput,
    typeFilter,
    categoryFilter,
    favoritesOnly,
    hasPhone,
    hasEmail,
    hasAddress,
    hasBirthday,
    sortBy,
    sortDir,
    categories,
  ])

  const showAZBar =
    !activeContact &&
    displayedItems.length > 0 &&
    (sortBy === "first_name" || sortBy === "last_name" || sortBy === "company")

  // Available A–Z letters across ALL displayed contacts
  const availableAZSet = useMemo(() => {
    const set = new Set<string>()
    if (sortBy !== "first_name" && sortBy !== "last_name" && sortBy !== "company") return set
    for (const c of displayedItems) {
      set.add(getAZLetterFromKey(getEffectiveContactSortKey(c, sortBy)))
    }
    return set
  }, [displayedItems, sortBy])

  // Lazy-load photos ONLY for visible rows via IntersectionObserver (debounced batch fetch)
  useEffect(() => {
    if (!userId || loading || displayedItems.length === 0) return
    const rootEl = listRootRef.current
    if (!rootEl || typeof IntersectionObserver === "undefined") return

    const scrollRoot = document.getElementById("main-scroll-container") || null

    const flushPhotos = async () => {
      const ids = Array.from(pendingPhotoIdsRef.current)
      pendingPhotoIdsRef.current.clear()
      if (ids.length === 0) return
      // Process in chunks of 40 so queries stay tiny
      for (let i = 0; i < ids.length; i += 40) {
        const slice = ids.slice(i, i + 40)
        const fetched = await fetchContactPhotosBatch(userId, slice)
        setPhotoMap((prev) => ({ ...prev, ...fetched }))
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let added = false
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const cid = (entry.target as HTMLElement).dataset.contactId
          if (cid && !requestedPhotoIdsRef.current.has(cid)) {
            requestedPhotoIdsRef.current.add(cid)
            pendingPhotoIdsRef.current.add(cid)
            added = true
          }
        }
        if (added) {
          if (photoFlushTimerRef.current) clearTimeout(photoFlushTimerRef.current)
          photoFlushTimerRef.current = setTimeout(flushPhotos, 80)
        }
      },
      { root: scrollRoot, rootMargin: "200px 0px" }
    )

    const nodes = rootEl.querySelectorAll<HTMLElement>("[data-contact-id]")
    nodes.forEach((n) => observer.observe(n))

    return () => {
      observer.disconnect()
      if (photoFlushTimerRef.current) {
        clearTimeout(photoFlushTimerRef.current)
        photoFlushTimerRef.current = null
      }
    }
  }, [userId, loading, displayedItems, viewMode])

  // --- VAULT-MATCHING SCROLL CONTAINER & A–Z JUMP ---
  const findContactsScrollContainer = useCallback((element?: HTMLElement | null): HTMLElement | null => {
    if (typeof document === "undefined") return null
    const mainEl = document.getElementById("main-scroll-container")
    if (mainEl && mainEl.scrollHeight > mainEl.clientHeight + 4 && (!element || mainEl.contains(element))) {
      return mainEl
    }
    let cur = element?.parentElement || null
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const oy = window.getComputedStyle(cur).overflowY
      if ((oy === "auto" || oy === "scroll") && cur.scrollHeight > cur.clientHeight + 4) {
        return cur
      }
      cur = cur.parentElement
    }
    return null
  }, [])

  const scrollToLetterAnchor = useCallback(
    (letter: string, instant: boolean) => {
      const element = document.getElementById(`contacts-letter-group-${letter}`)
      if (!element) return

      const headerHeight = stickyHeaderRef.current
        ? Math.ceil(stickyHeaderRef.current.getBoundingClientRect().height)
        : 0
      const container = findContactsScrollContainer(element)

      if (container) {
        const containerRect = container.getBoundingClientRect()
        const elementRect = element.getBoundingClientRect()
        const relativeTop = elementRect.top - containerRect.top + container.scrollTop
        container.scrollTo({
          top: Math.max(0, relativeTop - headerHeight - 4),
          behavior: instant ? "auto" : "smooth",
        })
      } else {
        const elementRect = element.getBoundingClientRect()
        window.scrollTo({
          top: Math.max(0, elementRect.top + window.scrollY - headerHeight - 4),
          behavior: instant ? "auto" : "smooth",
        })
      }
    },
    [findContactsScrollContainer]
  )

  const jumpToAZLetter = (letter: string, instant = false) => {
    if (!availableAZSet.has(letter)) return

    activeAZLetterRef.current = letter
    setActiveAZLetter(letter)
    if (azBubbleTimerRef.current) {
      clearTimeout(azBubbleTimerRef.current)
      azBubbleTimerRef.current = null
    }
    if (!isDraggingAZRef.current) {
      azBubbleTimerRef.current = setTimeout(() => {
        activeAZLetterRef.current = null
        setActiveAZLetter(null)
      }, 750)
    }

    requestAnimationFrame(() => scrollToLetterAnchor(letter, instant))
  }

  const resolveAZLetterFromPoint = (clientX: number, clientY: number): string | null => {
    if (typeof document !== "undefined") {
      const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null
      const attr = hit?.closest<HTMLElement>("[data-az-letter]")?.dataset?.azLetter
      if (attr) return attr
    }
    const container = azSidebarRef.current
    if (!container) return null
    const rect = container.getBoundingClientRect()
    const pct = Math.max(0, Math.min(0.999, (clientY - rect.top) / Math.max(1, rect.height)))
    const idx = Math.floor(pct * alphabet.length)
    return alphabet[Math.min(idx, alphabet.length - 1)] || null
  }

  const handleAZPointerSelect = (clientX: number, clientY: number, instant: boolean) => {
    const letter = resolveAZLetterFromPoint(clientX, clientY)
    if (!letter || !availableAZSet.has(letter)) return
    if (letter !== activeAZLetterRef.current || !instant) {
      jumpToAZLetter(letter, instant)
    }
  }

  const endAZDrag = () => {
    isDraggingAZRef.current = false
    setIsDraggingAZ(false)
    if (azBubbleTimerRef.current) clearTimeout(azBubbleTimerRef.current)
    azBubbleTimerRef.current = setTimeout(() => {
      activeAZLetterRef.current = null
      setActiveAZLetter(null)
    }, 350)
  }

  // --- CRUD & ACTIONS ---
  const openContactDetail = async (id: string) => {
    if (!userId) return
    setLoadingDetail(true)
    try {
      const full = await getContactDetail(userId, id)
      setActiveContact(full)
      if (full?.photo_thumb !== undefined) {
        setPhotoMap((prev) => ({ ...prev, [id]: full.photo_thumb ?? null }))
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load contact")
    } finally {
      setLoadingDetail(false)
    }
  }

  const handleSaveContact = async (draft: ContactDraft, existingId?: string) => {
    if (!userId) return
    if (existingId) {
      const updated = await updateContact(userId, existingId, draft, categories)
      setActiveContact(updated)
      setPhotoMap((prev) => ({ ...prev, [updated.id]: updated.photo_thumb ?? null }))
      toast.success("Contact updated")
    } else {
      const created = await createContact(userId, draft, categories)
      setActiveContact(created)
      setPhotoMap((prev) => ({ ...prev, [created.id]: created.photo_thumb ?? null }))
      toast.success("Contact created")
    }
    await loadAllContacts(true)
    await loadCategoriesAndTrash()
  }

  const handleToggleFav = async (item: ContactLightIndexItem | ContactFull, e?: React.MouseEvent) => {
    e?.stopPropagation()
    if (!userId) return
    const next = !item.is_favorite
    setAllItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_favorite: next } : x)))
    if (activeContact?.id === item.id) {
      setActiveContact((prev) => (prev ? { ...prev, is_favorite: next } : null))
    }
    try {
      await toggleFavorite(userId, item.id, next)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update favorite")
      loadAllContacts(true)
    }
  }

  const handleMoveToTrash = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    try {
      await softDeleteContacts(userId, ids)
      toast.success(`Moved ${ids.length} contact${ids.length === 1 ? "" : "s"} to Trash (30-day restore).`)
      if (activeContact && ids.includes(activeContact.id)) setActiveContact(null)
      setSelectedIds(new Set())
      await loadAllContacts(true)
      await loadCategoriesAndTrash()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to move to Trash")
    }
  }

  const handleRestoreFromTrash = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    try {
      await restoreContacts(userId, ids)
      toast.success(`Restored ${ids.length} contact${ids.length === 1 ? "" : "s"}.`)
      if (activeContact && ids.includes(activeContact.id)) setActiveContact(null)
      setSelectedIds(new Set())
      await loadAllContacts(true)
      await loadCategoriesAndTrash()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Restore failed")
    }
  }

  const handlePermanentDelete = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    if (!window.confirm(`Permanently delete ${ids.length} contact(s)? This cannot be undone.`)) return
    try {
      await permanentDeleteContacts(userId, ids)
      toast.success(`Permanently deleted ${ids.length} contact${ids.length === 1 ? "" : "s"}.`)
      if (activeContact && ids.includes(activeContact.id)) setActiveContact(null)
      setSelectedIds(new Set())
      await loadAllContacts(true)
      await loadCategoriesAndTrash()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed")
    }
  }

  const handleEmptyTrash = async () => {
    if (!userId || trashCount === 0) return
    if (!window.confirm(`Permanently delete all ${trashCount} contact(s) in Trash?`)) return
    try {
      await emptyTrash(userId)
      toast.success("Trash emptied.")
      setActiveContact(null)
      setSelectedIds(new Set())
      await loadAllContacts(true)
      await loadCategoriesAndTrash()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not empty Trash")
    }
  }

  const handleCreateCategory = async (name: string): Promise<ContactCategory | null> => {
    if (!userId) return null
    try {
      const created = await createCategory(userId, name)
      const fresh = await listCategories(userId, true)
      setCategories(fresh)
      toast.success(`Category "${created.name}" created`)
      return created
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not create category")
      return null
    }
  }

  const handleRenameCategory = async (catId: string) => {
    if (!userId || !renamingCatText.trim()) return
    try {
      await renameCategory(userId, catId, renamingCatText)
      const fresh = await listCategories(userId, true)
      setCategories(fresh)
      setRenamingCatId(null)
      setRenamingCatText("")
      toast.success("Category renamed")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not rename category")
    }
  }

  const handleDeleteCategory = async (cat: ContactCategory) => {
    if (!userId) return
    if (!window.confirm(`Delete category "${cat.name}"? Contacts in this category will NOT be deleted.`)) return
    try {
      await deleteCategory(userId, cat.id)
      const fresh = await listCategories(userId, true)
      setCategories(fresh)
      if (categoryFilter === cat.id) setCategoryFilter("all")
      toast.success(`Category "${cat.name}" deleted (contacts kept).`)
      await loadAllContacts(true)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not delete category")
    }
  }

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allDisplayedSelected =
    displayedItems.length > 0 && displayedItems.every((i) => selectedIds.has(i.id))

  const toggleSelectAllDisplayed = () => {
    if (allDisplayedSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(displayedItems.map((i) => i.id)))
    }
  }

  const triggerPrint = (mode: "list" | "single") => {
    setPrintMode(mode)
    setTimeout(() => window.print(), 80)
  }

  const selectedArr = useMemo(() => Array.from(selectedIds), [selectedIds])
  const azMode =
    sortBy === "first_name" || sortBy === "last_name" || sortBy === "company" ? sortBy : null

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Screen UI (hidden when printing) */}
      <div
        className={`mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6 print:hidden ${
          showAZBar ? "pr-11 sm:pr-14 pb-[72vh]" : "pb-24"
        }`}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            )}
            {setActivePage && (
              <button
                type="button"
                onClick={() => setActivePage("dashboard")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <LayoutDashboard className="h-4 w-4" /> Dashboard
              </button>
            )}
            <div className="ml-1 flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                {trashView ? "Contacts Trash" : "Contacts"}
              </h1>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                {displayedItems.length}
              </span>
              {onOpenHelp && (
                <button
                  type="button"
                  onClick={() => onOpenHelp("contacts")}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-400"
                  title="Contacts Help"
                  aria-label="Contacts Help"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIoTab("import")
                setIoOpen(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-400" /> Import / Export
            </button>
            <button
              type="button"
              onClick={() => setDupsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <GitMerge className="h-3.5 w-3.5 text-amber-400" /> Duplicates
            </button>
            <button
              type="button"
              onClick={() => setCatsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Tag className="h-3.5 w-3.5 text-indigo-400" /> Categories
            </button>
            <button
              type="button"
              onClick={() => {
                setTrashView((v) => !v)
                setSelectedIds(new Set())
                setActiveContact(null)
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                trashView
                  ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                  : "border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" /> Trash {trashCount > 0 ? `(${trashCount})` : ""}
            </button>
            <button
              type="button"
              onClick={() => triggerPrint("list")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              title="Print current list"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            {!trashView && (
              <button
                type="button"
                onClick={() => {
                  setEditingContact(null)
                  setFormOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                <Plus className="h-4 w-4" /> Add Contact
              </button>
            )}
          </div>
        </div>

        {/* Trash Notice */}
        {trashView && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-950/25 px-4 py-2.5 text-xs text-rose-200">
            <span>Items in Trash are kept for 30 days before automatic permanent removal.</span>
            {trashCount > 0 && (
              <button
                type="button"
                onClick={handleEmptyTrash}
                className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-500"
              >
                Empty Trash
              </button>
            )}
          </div>
        )}

        {/* STICKY Search, Sort, Filters & View Switcher Bar (Vault-style, desktop + phone) */}
        <div
          ref={stickyHeaderRef}
          className="sticky top-0 z-30 -mx-3 mt-3 border-b border-slate-800/80 bg-slate-950/95 px-3 py-3 backdrop-blur-md sm:-mx-6 sm:px-6"
        >
          {/* Row 1: Search + Sort + View Mode Switcher */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search all fields (name, phone, email, company, address, notes)..."
                className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-8 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sortPreset}
                onChange={(e) => setSortPreset(e.target.value as SortPresetKey)}
                className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                aria-label="Sort contacts"
              >
                {(Object.keys(SORT_PRESETS) as SortPresetKey[]).map((key) => (
                  <option key={key} value={key} className="bg-slate-900">
                    Sort: {SORT_PRESETS[key].label}
                  </option>
                ))}
              </select>

              <div
                className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5"
                role="group"
                aria-label="View mode"
              >
                <button
                  type="button"
                  onClick={() => changeViewMode("cards")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    viewMode === "cards"
                      ? "bg-cyan-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title="Card view"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => changeViewMode("compact")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    viewMode === "compact"
                      ? "bg-cyan-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title="Compact list view"
                >
                  <List className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Compact</span>
                </button>
                <button
                  type="button"
                  onClick={() => changeViewMode("table")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    viewMode === "table"
                      ? "bg-cyan-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title="Table view"
                >
                  <Table2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Table</span>
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Filters */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | ContactType)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-200"
              aria-label="Filter by type"
            >
              <option value="all">All types</option>
              <option value="personal">Personal</option>
              <option value="business">Business</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-200"
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              <option value="uncategorized">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setFavoritesOnly((f) => !f)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                favoritesOnly
                  ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Star className={`h-3 w-3 ${favoritesOnly ? "fill-amber-400 text-amber-400" : ""}`} />
              Favorites
            </button>

            <button
              type="button"
              onClick={() => setHasPhone((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                hasPhone
                  ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              Has phone
            </button>

            <button
              type="button"
              onClick={() => setHasEmail((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                hasEmail
                  ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              Has email
            </button>

            <button
              type="button"
              onClick={() => setHasAddress((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                hasAddress
                  ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              Has address
            </button>

            <button
              type="button"
              onClick={() => setHasBirthday((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                hasBirthday
                  ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              Has birthday
            </button>

            <button
              type="button"
              onClick={() => setCategoryFilter((cur) => (cur === "uncategorized" ? "all" : "uncategorized"))}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                categoryFilter === "uncategorized"
                  ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              Uncategorized
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
              >
                <FilterX className="h-3 w-3" /> Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedArr.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-cyan-200">{selectedArr.length} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-slate-400 hover:text-white"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!trashView ? (
                <>
                  {categories.length > 0 && (
                    <div className="flex items-center gap-1">
                      <select
                        value={bulkCatId}
                        onChange={(e) => setBulkCatId(e.target.value)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                      >
                        <option value="">Pick category...</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!bulkCatId}
                        onClick={async () => {
                          if (!bulkCatId) return
                          await bulkCategorize(userId, selectedArr, bulkCatId, "add")
                          toast.success("Added category to selected contacts")
                          loadAllContacts(true)
                        }}
                        className="rounded-lg bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                      >
                        + Tag
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await bulkFavorite(userId, selectedArr, true)
                      toast.success("Marked selected as favorite")
                      loadAllContacts(true)
                    }}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-amber-300 hover:bg-slate-700"
                  >
                    Favorite
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIoTab("export")
                      setIoOpen(true)
                    }}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-cyan-300 hover:bg-slate-700"
                  >
                    Export selected
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveToTrash(selectedArr)}
                    className="rounded-lg bg-rose-600/80 px-2.5 py-1 font-medium text-white hover:bg-rose-600"
                  >
                    Move to Trash
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleRestoreFromTrash(selectedArr)}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-500"
                  >
                    Restore selected
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePermanentDelete(selectedArr)}
                    className="rounded-lg bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500"
                  >
                    Delete permanently
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Main Content: Continuous List + Detail Panel */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div ref={listRootRef} className={activeContact ? "lg:col-span-7" : "lg:col-span-12"}>
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
              {/* List Header */}
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={toggleSelectAllDisplayed}
                  className="inline-flex items-center gap-1.5 hover:text-white"
                >
                  {allDisplayedSelected ? (
                    <CheckSquare className="h-4 w-4 text-cyan-400" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                  {allDisplayedSelected
                    ? `Deselect all (${displayedItems.length})`
                    : `Select all (${displayedItems.length})`}
                </button>
                <span>
                  {displayedItems.length === allItems.length
                    ? `${displayedItems.length} contact${displayedItems.length === 1 ? "" : "s"}`
                    : `${displayedItems.length} of ${allItems.length} contacts`}
                </span>
              </div>

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-400">Loading contacts...</div>
              ) : displayedItems.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                  <User className="h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">
                    {trashView
                      ? "Trash is empty"
                      : hasActiveFilters
                      ? "No contacts match your filters"
                      : "No contacts yet"}
                  </p>
                  {!trashView && !hasActiveFilters && (
                    <p className="text-xs text-slate-500">
                      Add a contact manually or import from Google CSV, Outlook CSV, vCard (.vcf), or JSON.
                    </p>
                  )}
                </div>
              ) : viewMode === "cards" ? (
                /* CARDS VIEW (continuous) */
                <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
                  {displayedItems.map((c, idx) => {
                    const checked = selectedIds.has(c.id)
                    const isOpen = activeContact?.id === c.id
                    const thumb = photoMap[c.id] ?? c.photo_thumb ?? null
                    const curLetter = azMode
                      ? getAZLetterFromKey(getEffectiveContactSortKey(c, azMode))
                      : null
                    const prevLetter =
                      azMode && idx > 0
                        ? getAZLetterFromKey(getEffectiveContactSortKey(displayedItems[idx - 1], azMode))
                        : null
                    const showLetterHeader = Boolean(showAZBar && curLetter && curLetter !== prevLetter)
                    return (
                      <React.Fragment key={c.id}>
                        {showLetterHeader && curLetter && (
                          <div
                            id={`contacts-letter-group-${curLetter}`}
                            className="col-span-full flex items-center gap-2 border-b border-slate-800/90 bg-slate-900/90 px-2.5 py-1.5 text-xs font-black tracking-wider text-cyan-300"
                          >
                            <span>{curLetter}</span>
                          </div>
                        )}
                        <div
                          id={`contact-row-${c.id}`}
                          data-contact-id={c.id}
                          onClick={() => openContactDetail(c.id)}
                          className={`flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition hover:border-slate-600 hover:bg-slate-800/70 ${
                            isOpen
                              ? "border-cyan-500/60 bg-cyan-950/25"
                              : "border-slate-800 bg-slate-950/60"
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={(e) => toggleSelect(c.id, e)}
                                  className="shrink-0 text-slate-400 hover:text-white"
                                  aria-label={`Select ${c.display_name}`}
                                >
                                  {checked ? (
                                    <CheckSquare className="h-4 w-4 text-cyan-400" />
                                  ) : (
                                    <Square className="h-4 w-4" />
                                  )}
                                </button>
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt=""
                                    className="h-10 w-10 shrink-0 rounded-full border border-slate-700 object-cover"
                                  />
                                ) : (
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-xs font-semibold text-cyan-300">
                                    {initialsOf(c.display_name)}
                                  </div>
                                )}
                              </div>
                              {!trashView && (
                                <button
                                  type="button"
                                  onClick={(e) => handleToggleFav(c, e)}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
                                  title="Toggle favorite"
                                >
                                  <Star
                                    className={`h-4 w-4 ${
                                      c.is_favorite ? "fill-amber-400 text-amber-400" : ""
                                    }`}
                                  />
                                </button>
                              )}
                            </div>

                            <div>
                              <div className="break-words text-sm font-semibold text-white">
                                {c.display_name}
                              </div>
                              {c.company && c.company !== c.display_name && (
                                <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
                                  <Building2 className="h-3 w-3 shrink-0" />
                                  <span className="break-words">{c.company}</span>
                                </div>
                              )}
                            </div>

                            <div className="space-y-0.5 text-xs text-slate-300">
                              {c.primary_phone && <div className="break-all">{c.primary_phone}</div>}
                              {c.primary_email && (
                                <div className="break-all text-slate-400">{c.primary_email}</div>
                              )}
                            </div>

                            {c.category_ids.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {c.category_ids.slice(0, 4).map((cid) => {
                                  const cat = categoryMap.get(cid)
                                  return cat ? (
                                    <span
                                      key={cid}
                                      className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300"
                                    >
                                      {cat.name}
                                    </span>
                                  ) : null
                                })}
                              </div>
                            )}
                          </div>

                          {!trashView && (c.primary_phone || c.primary_email) && (
                            <div className="flex items-center gap-2 border-t border-slate-800/80 pt-2 text-[11px]">
                              {c.primary_phone && (
                                <a
                                  href={`tel:${c.primary_phone}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  <Phone className="h-3 w-3" /> Call
                                </a>
                              )}
                              {c.primary_email && (
                                <a
                                  href={`mailto:${c.primary_email}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-1 text-sky-300 hover:bg-sky-500/25"
                                >
                                  <Mail className="h-3 w-3" /> Email
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </React.Fragment>
                    )
                  })}
                </div>
              ) : viewMode === "table" ? (
                /* TABLE VIEW (continuous) */
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <tr>
                        <th className="w-8 px-3 py-2.5"></th>
                        <th className="px-3 py-2.5 font-semibold">Name</th>
                        <th className="hidden px-3 py-2.5 font-semibold md:table-cell">Company</th>
                        <th className="px-3 py-2.5 font-semibold">Phone</th>
                        <th className="hidden px-3 py-2.5 font-semibold sm:table-cell">Email</th>
                        <th className="hidden px-3 py-2.5 font-semibold lg:table-cell">Categories</th>
                        <th className="w-16 px-3 py-2.5 text-right font-semibold"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {displayedItems.map((c, idx) => {
                        const checked = selectedIds.has(c.id)
                        const isOpen = activeContact?.id === c.id
                        const thumb = photoMap[c.id] ?? c.photo_thumb ?? null
                        const curLetter = azMode
                          ? getAZLetterFromKey(getEffectiveContactSortKey(c, azMode))
                          : null
                        const prevLetter =
                          azMode && idx > 0
                            ? getAZLetterFromKey(getEffectiveContactSortKey(displayedItems[idx - 1], azMode))
                            : null
                        const showLetterHeader = Boolean(showAZBar && curLetter && curLetter !== prevLetter)
                        return (
                          <React.Fragment key={c.id}>
                            {showLetterHeader && curLetter && (
                              <tr id={`contacts-letter-group-${curLetter}`} className="bg-slate-950/90">
                                <td
                                  colSpan={7}
                                  className="px-3 py-1.5 text-xs font-black tracking-wider text-cyan-300"
                                >
                                  {curLetter}
                                </td>
                              </tr>
                            )}
                            <tr
                              id={`contact-row-${c.id}`}
                              data-contact-id={c.id}
                              onClick={() => openContactDetail(c.id)}
                              className={`cursor-pointer transition hover:bg-slate-800/60 ${
                                isOpen ? "bg-cyan-950/30" : ""
                              }`}
                            >
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={(e) => toggleSelect(c.id, e)}
                                  className="text-slate-400 hover:text-white"
                                  aria-label={`Select ${c.display_name}`}
                                >
                                  {checked ? (
                                    <CheckSquare className="h-4 w-4 text-cyan-400" />
                                  ) : (
                                    <Square className="h-4 w-4" />
                                  )}
                                </button>
                              </td>
                              <td className="px-3 py-2 font-semibold text-white">
                                <div className="flex items-center gap-2">
                                  {thumb ? (
                                    <img
                                      src={thumb}
                                      alt=""
                                      className="h-6 w-6 shrink-0 rounded-full object-cover"
                                    />
                                  ) : null}
                                  <span className="break-words">{c.display_name}</span>
                                </div>
                              </td>
                              <td className="hidden px-3 py-2 text-slate-300 md:table-cell">
                                {c.company || "—"}
                              </td>
                              <td className="px-3 py-2 text-slate-200">
                                {c.primary_phone ? (
                                  <a
                                    href={`tel:${c.primary_phone}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="hover:text-cyan-300 hover:underline"
                                  >
                                    {c.primary_phone}
                                  </a>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="hidden px-3 py-2 text-slate-300 sm:table-cell">
                                {c.primary_email ? (
                                  <a
                                    href={`mailto:${c.primary_email}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="hover:text-cyan-300 hover:underline"
                                  >
                                    {c.primary_email}
                                  </a>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="hidden px-3 py-2 lg:table-cell">
                                <div className="flex flex-wrap gap-1">
                                  {c.category_ids.slice(0, 3).map((cid) => {
                                    const cat = categoryMap.get(cid)
                                    return cat ? (
                                      <span
                                        key={cid}
                                        className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300"
                                      >
                                        {cat.name}
                                      </span>
                                    ) : null
                                  })}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {!trashView && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleFav(c, e)}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-800"
                                    title="Toggle favorite"
                                  >
                                    <Star
                                      className={`h-3.5 w-3.5 ${
                                        c.is_favorite ? "fill-amber-400 text-amber-400" : ""
                                      }`}
                                    />
                                  </button>
                                )}
                              </td>
                            </tr>
                          </React.Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* COMPACT LIST VIEW (continuous) */
                <div className="divide-y divide-slate-800/80">
                  {displayedItems.map((c, idx) => {
                    const checked = selectedIds.has(c.id)
                    const isOpen = activeContact?.id === c.id
                    const thumb = photoMap[c.id] ?? c.photo_thumb ?? null
                    const curLetter = azMode
                      ? getAZLetterFromKey(getEffectiveContactSortKey(c, azMode))
                      : null
                    const prevLetter =
                      azMode && idx > 0
                        ? getAZLetterFromKey(getEffectiveContactSortKey(displayedItems[idx - 1], azMode))
                        : null
                    const showLetterHeader = Boolean(showAZBar && curLetter && curLetter !== prevLetter)
                    return (
                      <React.Fragment key={c.id}>
                        {showLetterHeader && curLetter && (
                          <div
                            id={`contacts-letter-group-${curLetter}`}
                            className="bg-slate-950/90 px-3 py-1.5 text-xs font-black tracking-wider text-cyan-300"
                          >
                            {curLetter}
                          </div>
                        )}
                        <div
                          id={`contact-row-${c.id}`}
                          data-contact-id={c.id}
                          onClick={() => openContactDetail(c.id)}
                          className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition hover:bg-slate-800/60 ${
                            isOpen ? "bg-cyan-950/30 ring-1 ring-inset ring-cyan-500/40" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => toggleSelect(c.id, e)}
                            className="shrink-0 text-slate-400 hover:text-white"
                            aria-label={`Select ${c.display_name}`}
                          >
                            {checked ? (
                              <CheckSquare className="h-4 w-4 text-cyan-400" />
                            ) : (
                              <Square className="h-4 w-4" />
                            )}
                          </button>

                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              className="h-9 w-9 shrink-0 rounded-full border border-slate-700 object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-xs font-semibold text-cyan-300">
                              {initialsOf(c.display_name)}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="break-words text-sm font-semibold text-white">
                                {c.display_name}
                              </span>
                              {c.contact_type === "business" && (
                                <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                              {c.company && c.company !== c.display_name && (
                                <span className="truncate">{c.company}</span>
                              )}
                              {c.primary_phone && <span className="truncate text-slate-300">{c.primary_phone}</span>}
                              {c.primary_email && <span className="truncate">{c.primary_email}</span>}
                            </div>
                            {c.category_ids.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {c.category_ids.slice(0, 4).map((cid) => {
                                  const cat = categoryMap.get(cid)
                                  if (!cat) return null
                                  return (
                                    <span
                                      key={cid}
                                      className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300"
                                    >
                                      {cat.name}
                                    </span>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {c.primary_phone && !trashView && (
                              <a
                                href={`tel:${c.primary_phone}`}
                                onClick={(e) => e.stopPropagation()}
                                className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-emerald-400 sm:inline-flex"
                                title={`Call ${c.primary_phone}`}
                              >
                                <Phone className="h-4 w-4" />
                              </a>
                            )}
                            {c.primary_email && !trashView && (
                              <a
                                href={`mailto:${c.primary_email}`}
                                onClick={(e) => e.stopPropagation()}
                                className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-sky-400 sm:inline-flex"
                                title={`Email ${c.primary_email}`}
                              >
                                <Mail className="h-4 w-4" />
                              </a>
                            )}
                            {!trashView && (
                              <button
                                type="button"
                                onClick={(e) => handleToggleFav(c, e)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
                                title="Toggle favorite"
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    c.is_favorite ? "fill-amber-400 text-amber-400" : ""
                                  }`}
                                />
                              </button>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Contact Detail Drawer / Card */}
          {(activeContact || loadingDetail) && (
            <div className="lg:col-span-5">
              <div className="sticky top-28 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
                {loadingDetail && !activeContact ? (
                  <div className="py-12 text-center text-sm text-slate-400">Loading details...</div>
                ) : activeContact ? (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {activeContact.photo_thumb ? (
                          <img
                            src={activeContact.photo_thumb}
                            alt=""
                            className="h-14 w-14 shrink-0 rounded-full border border-slate-700 object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-base font-bold text-cyan-300">
                            {initialsOf(activeContact.display_name)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h2 className="break-words text-lg font-bold text-white">
                            {activeContact.display_name}
                          </h2>
                          {(activeContact.job_title || activeContact.company) && (
                            <p className="text-xs text-slate-400">
                              {[activeContact.job_title, activeContact.department, activeContact.company]
                                .filter(Boolean)
                                .join(" • ")}
                            </p>
                          )}
                          <span className="mt-1 inline-block rounded bg-slate-800 px-2 py-0.5 text-[10px] capitalize text-slate-300">
                            {activeContact.contact_type}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveContact(null)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    {/* Quick Tap Actions */}
                    <div className="flex flex-wrap gap-2">
                      {activeContact.phones[0]?.value && (
                        <>
                          <a
                            href={`tel:${activeContact.phones[0].value}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600/20 px-3 py-1.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-600/30"
                          >
                            <Phone className="h-3.5 w-3.5" /> Call
                          </a>
                          <a
                            href={`sms:${activeContact.phones[0].value}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600/20 px-3 py-1.5 text-xs font-medium text-sky-300 ring-1 ring-sky-500/40 hover:bg-sky-600/30"
                          >
                            <MessageSquare className="h-3.5 w-3.5" /> Text
                          </a>
                        </>
                      )}
                      {activeContact.emails[0]?.value && (
                        <a
                          href={`mailto:${activeContact.emails[0].value}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600/20 px-3 py-1.5 text-xs font-medium text-indigo-300 ring-1 ring-indigo-500/40 hover:bg-indigo-600/30"
                        >
                          <Mail className="h-3.5 w-3.5" /> Email
                        </a>
                      )}
                      {activeContact.addresses[0] && (
                        <a
                          href={mapsUrlFor(formatAddressOneLine(activeContact.addresses[0]))}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600/20 px-3 py-1.5 text-xs font-medium text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-600/30"
                        >
                          <MapPin className="h-3.5 w-3.5" /> Map
                        </a>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 border-y border-slate-800 py-2.5 text-xs">
                      {!trashView ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingContact(activeContact)
                              setFormOpen(true)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFav(activeContact)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                activeContact.is_favorite ? "fill-amber-400 text-amber-400" : ""
                              }`}
                            />
                            {activeContact.is_favorite ? "Favorited" : "Favorite"}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPrint("single")}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
                          >
                            <Printer className="h-3.5 w-3.5" /> Print
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveToTrash([activeContact.id])}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-3 py-1.5 font-medium text-rose-300 hover:bg-rose-500/25"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Trash
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRestoreFromTrash([activeContact.id])}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDelete([activeContact.id])}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete permanently
                          </button>
                        </>
                      )}
                    </div>

                    {/* All Fields */}
                    <div className="space-y-3 text-xs">
                      {activeContact.phones.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Phones</div>
                          <div className="space-y-1">
                            {activeContact.phones.map((p, i) => (
                              <div key={i} className="flex items-center justify-between gap-2">
                                <span className="text-slate-400">{p.label}</span>
                                <div className="flex items-center gap-2">
                                  <a href={`tel:${p.value}`} className="text-cyan-300 hover:underline">
                                    {p.value}
                                  </a>
                                  <a
                                    href={`sms:${p.value}`}
                                    className="text-[11px] text-slate-400 hover:text-white"
                                    title="Text"
                                  >
                                    SMS
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeContact.emails.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Emails</div>
                          <div className="space-y-1">
                            {activeContact.emails.map((em, i) => (
                              <div key={i} className="flex items-center justify-between gap-2">
                                <span className="text-slate-400">{em.label}</span>
                                <a href={`mailto:${em.value}`} className="truncate text-cyan-300 hover:underline">
                                  {em.value}
                                </a>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeContact.addresses.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">
                            Addresses
                          </div>
                          <div className="space-y-1.5">
                            {activeContact.addresses.map((a, i) => {
                              const line = formatAddressOneLine(a)
                              return (
                                <div key={i} className="flex items-start justify-between gap-2">
                                  <span className="text-slate-400">{a.label}</span>
                                  <a
                                    href={mapsUrlFor(line)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-right text-cyan-300 hover:underline"
                                  >
                                    {line}
                                  </a>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {activeContact.websites.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">
                            Websites
                          </div>
                          <div className="space-y-1">
                            {activeContact.websites.map((w, i) => {
                              const href = /^https?:\/\//i.test(w.value) ? w.value : `https://${w.value}`
                              return (
                                <div key={i} className="flex items-center justify-between gap-2">
                                  <span className="text-slate-400">{w.label}</span>
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 truncate text-cyan-300 hover:underline"
                                  >
                                    <Globe className="h-3 w-3 shrink-0" /> {w.value}
                                  </a>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {(() => {
                        const bday = formatBirthdayDisplay(activeContact.birthday, activeContact.other_dates)
                        return bday.display ? (
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <Cake className="h-3.5 w-3.5" /> Birthday
                            </span>
                            <span className="text-slate-200">{bday.display}</span>
                          </div>
                        ) : null
                      })()}

                      {getVisibleOtherDates(activeContact.other_dates).length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">
                            Other dates
                          </div>
                          {getVisibleOtherDates(activeContact.other_dates).map((d, i) => (
                            <div key={i} className="flex justify-between">
                              <span className="text-slate-400">{d.label}</span>
                              <span className="text-slate-200">{d.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeContact.relationships.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">
                            Relationships
                          </div>
                          {activeContact.relationships.map((r, i) => (
                            <div key={i} className="flex justify-between">
                              <span className="text-slate-400">{r.label}</span>
                              <span className="text-slate-200">{r.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {(activeContact.nickname ||
                        activeContact.file_as ||
                        activeContact.phonetic_first ||
                        activeContact.phonetic_last) && (
                        <div className="space-y-1 border-t border-slate-800 pt-2">
                          {activeContact.nickname && (
                            <div className="flex justify-between">
                              <span className="text-slate-400">Nickname</span>
                              <span className="text-slate-200">{activeContact.nickname}</span>
                            </div>
                          )}
                          {activeContact.file_as && (
                            <div className="flex justify-between">
                              <span className="text-slate-400">File as</span>
                              <span className="text-slate-200">{activeContact.file_as}</span>
                            </div>
                          )}
                          {(activeContact.phonetic_first ||
                            activeContact.phonetic_middle ||
                            activeContact.phonetic_last) && (
                            <div className="flex justify-between">
                              <span className="text-slate-400">Phonetic</span>
                              <span className="text-slate-200">
                                {[
                                  activeContact.phonetic_first,
                                  activeContact.phonetic_middle,
                                  activeContact.phonetic_last,
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {activeContact.category_ids.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {activeContact.category_ids.map((cid) => {
                            const cat = categoryMap.get(cid)
                            return cat ? (
                              <span
                                key={cid}
                                className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] text-cyan-300"
                              >
                                {cat.name}
                              </span>
                            ) : null
                          })}
                        </div>
                      )}

                      {activeContact.custom_fields.length > 0 && (
                        <div>
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">
                            Custom fields
                          </div>
                          {activeContact.custom_fields.map((cf, i) => (
                            <div key={i} className="flex justify-between gap-2">
                              <span className="text-slate-400">{cf.label}</span>
                              <span className="text-right text-slate-200">{cf.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeContact.notes && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                          <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Notes</div>
                          <p className="whitespace-pre-wrap text-slate-200">{activeContact.notes}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Vault-style Right-Edge A–Z Jump Bar */}
      {showAZBar && (
        <>
          <div
            ref={azSidebarRef}
            data-az-ruler="true"
            aria-label="A–Z jump bar"
            style={{ touchAction: "none" }}
            className={`fixed right-0 top-24 bottom-6 z-[110] flex w-9 select-none touch-none flex-col items-center justify-center transition-colors duration-200 print:hidden ${
              isDraggingAZ ? "bg-black/60 backdrop-blur-md" : "bg-transparent"
            }`}
            onPointerDown={(e) => {
              e.preventDefault()
              try {
                e.currentTarget.setPointerCapture(e.pointerId)
              } catch {}
              isDraggingAZRef.current = true
              setIsDraggingAZ(true)
              handleAZPointerSelect(e.clientX, e.clientY, false)
            }}
            onPointerMove={(e) => {
              if (!isDraggingAZRef.current) return
              e.preventDefault()
              handleAZPointerSelect(e.clientX, e.clientY, true)
            }}
            onPointerUp={endAZDrag}
            onPointerCancel={endAZDrag}
          >
            <div className="flex h-full w-full flex-col items-center justify-between py-2">
              {alphabet.map((letter) => {
                const hasItems = availableAZSet.has(letter)
                const isActive = activeAZLetter === letter
                return (
                  <div
                    key={letter}
                    data-az-letter={letter}
                    aria-disabled={!hasItems}
                    className={`flex w-full flex-1 items-center justify-center text-[10px] font-black transition-transform ${
                      isActive
                        ? "scale-125 text-cyan-400"
                        : hasItems
                        ? "cursor-pointer text-slate-300 hover:text-cyan-300"
                        : "cursor-default text-slate-700 opacity-35"
                    }`}
                  >
                    {letter}
                  </div>
                )
              })}
            </div>
          </div>

          {activeAZLetter && (
            <div
              data-scroll-top-ignore="true"
              className="pointer-events-none fixed left-1/2 top-1/2 z-[120] flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl border border-cyan-500/40 bg-slate-900/90 text-4xl font-black text-cyan-300 shadow-2xl backdrop-blur-md print:hidden"
            >
              {activeAZLetter}
            </div>
          )}
        </>
      )}

      {/* Categories Manager Modal */}
      {catsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-semibold">Manage Categories</h2>
              <button
                type="button"
                onClick={() => setCatsOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Deleting a category removes only the label — it never deletes any contacts.
            </p>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newCatInput}
                onChange={(e) => setNewCatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newCatInput.trim()) {
                    handleCreateCategory(newCatInput).then(() => setNewCatInput(""))
                  }
                }}
                placeholder="New category name..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (newCatInput.trim()) {
                    handleCreateCategory(newCatInput).then(() => setNewCatInput(""))
                  }
                }}
                className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                Add
              </button>
            </div>

            <div className="mt-4 max-h-64 divide-y divide-slate-800 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60">
              {categories.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">No categories yet.</p>
              ) : (
                categories.map((cat) => (
                  <div key={cat.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    {renamingCatId === cat.id ? (
                      <div className="flex flex-1 gap-1.5">
                        <input
                          type="text"
                          value={renamingCatText}
                          onChange={(e) => setRenamingCatText(e.target.value)}
                          className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameCategory(cat.id)}
                          className="rounded bg-cyan-600 px-2 py-1 font-medium text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingCatId(null)}
                          className="rounded bg-slate-800 px-2 py-1 text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-medium text-slate-200">{cat.name}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingCatId(cat.id)
                              setRenamingCatText(cat.name)
                            }}
                            className="text-cyan-400 hover:text-cyan-300"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            className="text-rose-400 hover:text-rose-300"
                          >
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <ContactFormModal
        open={formOpen}
        initial={editingContact}
        categories={categories}
        onClose={() => {
          setFormOpen(false)
          setEditingContact(null)
        }}
        onSave={handleSaveContact}
        onQuickCreateCategory={handleCreateCategory}
      />

      <ContactsImportExportModal
        open={ioOpen}
        initialTab={ioTab}
        userId={userId}
        categories={categories}
        selectedIds={selectedArr}
        totalCount={displayedItems.length}
        filterOpts={{
          search: searchInput.trim(),
          sortBy,
          sortDir,
          typeFilter,
          categoryId: categoryFilter,
          favoritesOnly,
          hasPhone,
          hasEmail,
          hasAddress,
          hasBirthday,
          trashOnly: trashView,
          categories,
        }}
        onClose={() => setIoOpen(false)}
        onCompleted={() => {
          loadAllContacts(true)
          loadCategoriesAndTrash()
        }}
      />

      <ContactsDuplicatesModal
        open={dupsOpen}
        userId={userId}
        categories={categories}
        onClose={() => setDupsOpen(false)}
        onMerged={() => {
          loadAllContacts(true)
          loadCategoriesAndTrash()
        }}
      />

      {/* Print-only white-background view */}
      <div className="hidden bg-white p-6 text-black print:block">
        {printMode === "single" && activeContact ? (
          <div className="space-y-3">
            <h1 className="text-2xl font-bold">{activeContact.display_name}</h1>
            {(activeContact.job_title || activeContact.company) && (
              <p className="text-sm text-gray-700">
                {[activeContact.job_title, activeContact.department, activeContact.company]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            )}
            <hr />
            {activeContact.phones.map((p, i) => (
              <div key={i} className="text-sm">
                <strong>Phone ({p.label}):</strong> {p.value}
              </div>
            ))}
            {activeContact.emails.map((e, i) => (
              <div key={i} className="text-sm">
                <strong>Email ({e.label}):</strong> {e.value}
              </div>
            ))}
            {activeContact.addresses.map((a, i) => (
              <div key={i} className="text-sm">
                <strong>Address ({a.label}):</strong> {formatAddressOneLine(a)}
              </div>
            ))}
            {(() => {
              const b = formatBirthdayDisplay(activeContact.birthday, activeContact.other_dates)
              return b.display ? (
                <div className="text-sm">
                  <strong>Birthday:</strong> {b.display}
                </div>
              ) : null
            })()}
            {activeContact.notes && (
              <div className="pt-2 text-sm whitespace-pre-wrap">
                <strong>Notes:</strong>
                <div>{activeContact.notes}</div>
              </div>
            )}
          </div>
        ) : (
          <div>
            <h1 className="mb-3 text-xl font-bold">Contacts ({displayedItems.length})</h1>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-gray-400">
                  <th className="py-1.5 pr-3">Name</th>
                  <th className="py-1.5 pr-3">Company</th>
                  <th className="py-1.5 pr-3">Phone</th>
                  <th className="py-1.5">Email</th>
                </tr>
              </thead>
              <tbody>
                {displayedItems.map((c) => (
                  <tr key={c.id} className="border-b border-gray-200">
                    <td className="py-1.5 pr-3 font-medium">{c.display_name}</td>
                    <td className="py-1.5 pr-3">{c.company || ""}</td>
                    <td className="py-1.5 pr-3">{c.primary_phone || ""}</td>
                    <td className="py-1.5">{c.primary_email || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
