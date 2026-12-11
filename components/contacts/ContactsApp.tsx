"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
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
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  Building2,
  User,
  CheckSquare,
  Square,
  Cake,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import {
  bulkCategorize,
  bulkFavorite,
  clearContactsCaches,
  createCategory,
  createContact,
  deleteCategory,
  emptyTrash,
  getContactDetail,
  getTrashCount,
  listCategories,
  listContactsPage,
  permanentDeleteContacts,
  pruneExpiredTrash,
  renameCategory,
  restoreContacts,
  softDeleteContacts,
  toggleFavorite,
  updateContact,
} from "@/lib/contacts-service"
import {
  formatAddressOneLine,
  formatBirthdayDisplay,
  getVisibleOtherDates,
  type ContactCategory,
  type ContactDraft,
  type ContactFull,
  type ContactListItem,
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

const PAGE_SIZE = 50

function initialsOf(name?: string | null): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function mapsUrlFor(addr: ReturnType<typeof formatAddressOneLine>): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`
}

export default function ContactsApp({ onBack, onOpenHelp, setActivePage }: ContactsAppProps) {
  const { user } = useAuth()
  const userId = user?.id || ""

  // List & filter state
  const [items, setItems] = useState<ContactListItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [trashCount, setTrashCount] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState<ContactCategory[]>([])

  const [searchInput, setSearchInput] = useState("")
  const [searchDebounced, setSearchDebounced] = useState("")
  const [sortBy, setSortBy] = useState<ContactSortBy>("first_name")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc")
  const [typeFilter, setTypeFilter] = useState<"all" | ContactType>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [favoritesOnly, setFavoritesOnly] = useState(false)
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

  // Print target: either the single open contact or the current page list
  const [printMode, setPrintMode] = useState<"list" | "single">("list")

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchDebounced(searchInput.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(t)
  }, [searchInput])

  // Clear caches if user changes
  useEffect(() => {
    return () => {
      if (userId) clearContactsCaches(userId)
    }
  }, [userId])

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  )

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

  const loadList = useCallback(async () => {
    if (!userId) return
    setLoading(true)
    try {
      const res = await listContactsPage(userId, {
        page,
        pageSize: PAGE_SIZE,
        search: searchDebounced,
        sortBy,
        sortDir,
        typeFilter,
        categoryId: categoryFilter,
        favoritesOnly,
        trashOnly: trashView,
        categories,
      })
      setItems(res.items)
      setTotalCount(res.totalCount)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load contacts")
    } finally {
      setLoading(false)
    }
  }, [
    userId,
    page,
    searchDebounced,
    sortBy,
    sortDir,
    typeFilter,
    categoryFilter,
    favoritesOnly,
    trashView,
    categories,
  ])

  useEffect(() => {
    loadCategoriesAndTrash()
  }, [loadCategoriesAndTrash])

  useEffect(() => {
    loadList()
  }, [loadList])

  // Prune >30d expired Trash when opening Trash view
  useEffect(() => {
    if (!userId || !trashView) return
    pruneExpiredTrash(userId).then((pruned) => {
      if (pruned > 0) {
        toast.info(`Removed ${pruned} expired item${pruned === 1 ? "" : "s"} from Trash (older than 30 days).`)
        loadList()
        loadCategoriesAndTrash()
      }
    })
  }, [userId, trashView, loadList, loadCategoriesAndTrash])

  const openContactDetail = async (id: string) => {
    if (!userId) return
    setLoadingDetail(true)
    try {
      const full = await getContactDetail(userId, id)
      setActiveContact(full)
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
      toast.success("Contact updated")
    } else {
      const created = await createContact(userId, draft, categories)
      setActiveContact(created)
      toast.success("Contact created")
    }
    await loadList()
    await loadCategoriesAndTrash()
  }

  const handleToggleFav = async (item: ContactListItem | ContactFull, e?: React.MouseEvent) => {
    e?.stopPropagation()
    if (!userId) return
    const next = !item.is_favorite
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_favorite: next } : x)))
    if (activeContact?.id === item.id) {
      setActiveContact((prev) => (prev ? { ...prev, is_favorite: next } : null))
    }
    try {
      await toggleFavorite(userId, item.id, next)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update favorite")
      loadList()
    }
  }

  const handleMoveToTrash = async (ids: string[]) => {
    if (!userId || ids.length === 0) return
    try {
      await softDeleteContacts(userId, ids)
      toast.success(`Moved ${ids.length} contact${ids.length === 1 ? "" : "s"} to Trash (30-day restore).`)
      if (activeContact && ids.includes(activeContact.id)) setActiveContact(null)
      setSelectedIds(new Set())
      await loadList()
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
      await loadList()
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
      await loadList()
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
      await loadList()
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
      await loadList()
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

  const toggleSelectAllPage = () => {
    const pageIds = items.map((i) => i.id)
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(pageIds))
    }
  }

  const triggerPrint = (mode: "list" | "single") => {
    setPrintMode(mode)
    setTimeout(() => window.print(), 80)
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const selectedArr = useMemo(() => Array.from(selectedIds), [selectedIds])

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Screen UI (hidden when printing) */}
      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6 print:hidden">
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
                {totalCount}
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
                setPage(1)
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

        {/* Search, Sort & Filters */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search all fields (name, phone, email, company, address, notes, custom fields)..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-8 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Type filter */}
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as "all" | ContactType)
                setPage(1)
              }}
              className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-slate-200"
              aria-label="Filter by type"
            >
              <option value="all">All types</option>
              <option value="personal">Personal</option>
              <option value="business">Business</option>
            </select>

            {/* Category filter */}
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value)
                setPage(1)
              }}
              className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-slate-200"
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

            {/* Favorites filter */}
            <button
              type="button"
              onClick={() => {
                setFavoritesOnly((f) => !f)
                setPage(1)
              }}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                favoritesOnly
                  ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${favoritesOnly ? "fill-amber-400 text-amber-400" : ""}`} />
              Favorites
            </button>

            {/* Sort */}
            <div className="inline-flex items-center rounded-xl border border-slate-800 bg-slate-900">
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as ContactSortBy)
                  setPage(1)
                }}
                className="bg-transparent px-2.5 py-2 text-xs text-slate-200 focus:outline-none"
                aria-label="Sort contacts"
              >
                <option value="first_name" className="bg-slate-900">
                  Sort: First name
                </option>
                <option value="last_name" className="bg-slate-900">
                  Sort: Last name
                </option>
                <option value="company" className="bg-slate-900">
                  Sort: Company
                </option>
                <option value="category" className="bg-slate-900">
                  Sort: Category
                </option>
                <option value="created_at" className="bg-slate-900">
                  Sort: Date added
                </option>
                <option value="updated_at" className="bg-slate-900">
                  Sort: Last updated
                </option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setSortDir((d) => (d === "asc" ? "desc" : "asc"))
                  setPage(1)
                }}
                className="border-l border-slate-800 px-2 py-2 text-slate-400 hover:text-white"
                title={sortDir === "asc" ? "Ascending" : "Descending"}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
              </button>
            </div>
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
                          loadList()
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
                      loadList()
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

        {/* Main Content: List + Detail Panel */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Contact List */}
          <div className={activeContact ? "lg:col-span-7" : "lg:col-span-12"}>
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
              {/* List Header */}
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={toggleSelectAllPage}
                  className="inline-flex items-center gap-1.5 hover:text-white"
                >
                  {items.length > 0 && items.every((i) => selectedIds.has(i.id)) ? (
                    <CheckSquare className="h-4 w-4 text-cyan-400" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                  Select page ({items.length})
                </button>
                <span>
                  {totalCount === 0
                    ? "0 contacts"
                    : `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, totalCount)} of ${totalCount}`}
                </span>
              </div>

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-400">Loading contacts...</div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12 text-center px-4">
                  <User className="h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">
                    {trashView
                      ? "Trash is empty"
                      : searchDebounced || typeFilter !== "all" || categoryFilter !== "all" || favoritesOnly
                      ? "No contacts match your filters"
                      : "No contacts yet"}
                  </p>
                  {!trashView && !searchDebounced && (
                    <p className="text-xs text-slate-500">
                      Add a contact manually or import from Google CSV, Outlook CSV, vCard (.vcf), or JSON.
                    </p>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {items.map((c) => {
                    const checked = selectedIds.has(c.id)
                    const isOpen = activeContact?.id === c.id
                    return (
                      <div
                        key={c.id}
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

                        {/* Avatar */}
                        {c.photo_thumb ? (
                          <img
                            src={c.photo_thumb}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-full border border-slate-700 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-xs font-semibold text-cyan-300">
                            {initialsOf(c.display_name)}
                          </div>
                        )}

                        {/* Name, Company, Contact Info */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-white">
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

                        {/* Quick actions */}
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
                    )
                  })}
                </div>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-slate-800 px-3 py-2.5 text-xs">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                  <span className="text-slate-400">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Contact Detail Drawer / Card */}
          {(activeContact || loadingDetail) && (
            <div className="lg:col-span-5">
              <div className="sticky top-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
                {loadingDetail && !activeContact ? (
                  <div className="py-12 text-center text-sm text-slate-400">Loading details...</div>
                ) : activeContact ? (
                  <div className="space-y-4">
                    {/* Detail Header */}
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
                          <h2 className="truncate text-lg font-bold text-white">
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
        totalCount={totalCount}
        filterOpts={{
          search: searchDebounced,
          sortBy,
          sortDir,
          typeFilter,
          categoryId: categoryFilter,
          favoritesOnly,
          trashOnly: trashView,
          categories,
        }}
        onClose={() => setIoOpen(false)}
        onCompleted={() => {
          loadList()
          loadCategoriesAndTrash()
        }}
      />

      <ContactsDuplicatesModal
        open={dupsOpen}
        userId={userId}
        categories={categories}
        onClose={() => setDupsOpen(false)}
        onMerged={() => {
          loadList()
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
            <h1 className="mb-3 text-xl font-bold">Contacts ({items.length} shown of {totalCount})</h1>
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
                {items.map((c) => (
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
