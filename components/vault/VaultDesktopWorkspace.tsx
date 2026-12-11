"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import { CSS } from "@dnd-kit/utilities"
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns,
  Copy,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  GripVertical,
  HelpCircle,
  Key,
  LayoutDashboard,
  LayoutGrid,
  List,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  Table as TableIcon,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { ModuleIcon } from "@/components/module-icon"
import { PaidSubscriptionButton } from "@/components/paid-subscription-button"
import { VaultDetailsLoader } from "@/lib/vault-details-loader"
import {
  getFolderVisualStyle,
  getVaultLetterHeadingToken,
  getVaultRecordColorToken,
  readSavedVaultColorMode,
  saveVaultColorMode,
  type VaultColorMode,
} from "@/lib/vault-colors"

const AZ_LETTERS = [
  "#",
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
] as const

const SHOW_FOLDERS_STORAGE_KEY = "slh_vault_show_folders"
const SHOW_FAVICONS_STORAGE_KEY = "slh_vault_show_favicons"

function parseWebsites(raw?: unknown): string[] {
  if (!raw || typeof raw !== "string") return []
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function toFullUrl(raw: string): string {
  const s = raw.trim()
  return /^https?:\/\//i.test(s) ? s : `https://${s}`
}

function extractDomain(url?: unknown): string {
  const first = parseWebsites(url)[0] || ""
  if (!first) return ""
  try {
    return new URL(toFullUrl(first)).hostname.replace(/^www\./i, "")
  } catch {
    return first.replace(/^https?:\/\//i, "").split("/")[0] || ""
  }
}

function getFirstLetterKey(title?: unknown): string {
  const ch = String(title ?? "").trim().charAt(0).toUpperCase()
  return ch >= "A" && ch <= "Z" ? ch : "#"
}

function formatSafeDate(value?: unknown): string {
  if (!value) return "—"
  const d = new Date(value as any)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString()
}

async function safeCopyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    if (typeof document !== "undefined") {
      const ta = document.createElement("textarea")
      ta.value = text
      ta.setAttribute("readonly", "")
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand("copy")
      document.body.removeChild(ta)
      return ok
    }
  } catch {
    // ignore fallback errors
  }
  return false
}

function RecordAvatar({
  title,
  website,
  category,
  colorMode,
  showFavicons,
  size = "md",
}: {
  title?: string
  website?: string
  category?: string
  colorMode: VaultColorMode
  showFavicons: boolean
  size?: "sm" | "md"
}) {
  const [imgErr, setImgErr] = useState(false)
  const domain = extractDomain(website)
  const token = getVaultRecordColorToken(colorMode, String(title ?? ""), String(category ?? ""))
  const initial = String(title ?? "?").trim().charAt(0).toUpperCase() || "?"
  const boxCls = size === "sm" ? "h-7 w-7 rounded-lg text-xs" : "h-9 w-9 rounded-xl text-sm"
  const imgCls = size === "sm" ? "h-4 w-4" : "h-5 w-5"

  useEffect(() => {
    setImgErr(false)
  }, [domain, showFavicons])

  if (showFavicons && domain && !imgErr) {
    return (
      <div className={`${boxCls} border ${token.border} ${token.bg} flex items-center justify-center shrink-0 overflow-hidden`}>
        <img
          src={`/api/vault-favicon?domain=${encodeURIComponent(domain)}`}
          alt=""
          className={`${imgCls} object-contain`}
          loading="lazy"
          onError={() => setImgErr(true)}
        />
      </div>
    )
  }

  return (
    <div className={`${boxCls} border ${token.border} ${token.bg} ${token.text} flex items-center justify-center shrink-0 font-black`}>
      {initial}
    </div>
  )
}

function DroppableFolderItem({
  folderId,
  className,
  children,
}: {
  folderId: string
  className?: string
  children: React.ReactNode
}) {
  const { isOver, setNodeRef } = useDroppable({ id: `folder:${folderId}` })
  return (
    <div
      ref={setNodeRef}
      className={`${className || ""} ${isOver ? "ring-2 ring-cyan-400 bg-cyan-500/15" : ""}`}
    >
      {children}
    </div>
  )
}

function DraggableRecordCard({
  record,
  isSelected,
  compact,
  colorMode,
  showFavicons,
  onSelect,
  onCopyUsername,
  onCopyPassword,
  onToggleFavorite,
  onEdit,
  onMove,
  onDuplicate,
  onToggleArchive,
  onDelete,
}: {
  record: any
  isSelected: boolean
  compact: boolean
  colorMode: VaultColorMode
  showFavicons: boolean
  onSelect: () => void
  onCopyUsername: () => void
  onCopyPassword: () => void
  onToggleFavorite: () => void
  onEdit: () => void
  onMove: () => void
  onDuplicate: () => void
  onToggleArchive: () => void
  onDelete: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `record:${record.id}`,
  })
  const style: React.CSSProperties | undefined = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: 40, opacity: 0.85 }
    : undefined

  const token = getVaultRecordColorToken(colorMode, record.title, record.category)
  const domain = extractDomain(record.website)
  const isFav = Boolean(record.is_favorite || record.isFavorite)

  if (compact) {
    // Compact density: full wrapping title with flexible height (no ellipsis/clipping)
    return (
      <div
        ref={setNodeRef}
        style={style}
        onClick={onSelect}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onSelect()
          }
        }}
        className={`group relative min-h-11 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer select-none flex flex-col gap-1.5 overflow-hidden ${
          isSelected
            ? "bg-cyan-500/15 border-cyan-400/50"
            : `bg-slate-900/90 hover:bg-slate-900 ${token.border}`
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          <span
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            title="Drag onto a folder to move"
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 text-slate-400 cursor-grab active:cursor-grabbing -ml-1 mt-0.5 shrink-0"
          >
            <GripVertical className="h-3 w-3" />
          </span>
          <div className="text-xs font-bold text-white leading-snug break-words [overflow-wrap:anywhere] min-w-0 flex-1">
            {record.title || "Untitled"}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pl-4 min-w-0 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
            <RecordAvatar
              title={record.title}
              website={record.website}
              category={record.category}
              colorMode={colorMode}
              showFavicons={showFavicons}
              size="sm"
            />
            {(record.username || domain) && (
              <span className="text-[11px] text-slate-400 break-words [overflow-wrap:anywhere]">
                {record.username || domain}
              </span>
            )}
            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${token.border} ${token.bg} ${token.text}`}>
              {record.category || "Logins"}
            </span>
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={onCopyPassword}
                title="Copy password (on demand; clears in 30s)"
                aria-label="Copy password"
                className="h-7 w-7 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 inline-flex items-center justify-center cursor-pointer"
              >
                <Key className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={onEdit}
                title="Edit"
                aria-label="Edit"
                className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Edit className="h-3 w-3" />
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFav ? "Unfavorite" : "Favorite"}
              className="h-7 w-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Star className={`h-3.5 w-3.5 ${isFav ? "text-amber-400 fill-amber-400" : "text-slate-600 group-hover:text-slate-400"}`} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onSelect()
        }
      }}
      className={`group relative rounded-2xl border p-3.5 transition-colors cursor-pointer select-none flex flex-col justify-between gap-2.5 overflow-hidden ${
        isSelected
          ? "bg-cyan-500/15 border-cyan-400/50"
          : `bg-slate-900/90 hover:bg-slate-900 ${token.border}`
      } ${isDragging ? "opacity-85" : ""}`}
    >
      {/* Full wrapping title on top (no ellipsis, no line-clamp, grows card height as needed) */}
      <div className="flex items-start gap-1.5 min-w-0">
        <span
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          title="Drag onto a folder to move"
          className="opacity-0 group-hover:opacity-60 hover:!opacity-100 text-slate-400 cursor-grab active:cursor-grabbing -ml-1 mt-0.5 shrink-0"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
        <div className="text-sm font-bold text-white leading-snug break-words [overflow-wrap:anywhere] min-w-0 flex-1">
          {record.title || "Untitled"}
        </div>
      </div>

      {/* Metadata below title: icon, website, username, star */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <RecordAvatar
            title={record.title}
            website={record.website}
            category={record.category}
            colorMode={colorMode}
            showFavicons={showFavicons}
          />
          <div className="min-w-0 flex-1">
            {domain && (
              <div className="text-[11px] text-slate-400 break-words [overflow-wrap:anywhere]">{domain}</div>
            )}
            {record.username && (
              <div className="text-[11px] text-slate-300 break-words [overflow-wrap:anywhere] mt-0.5">
                {record.username}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onToggleFavorite()
          }}
          aria-label={isFav ? "Unfavorite" : "Favorite"}
          className="h-7 w-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Star className={`h-3.5 w-3.5 ${isFav ? "text-amber-400 fill-amber-400" : "text-slate-600 group-hover:text-slate-400"}`} />
        </button>
      </div>

      {/* Bottom row: category chip + hover quick actions */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${token.border} ${token.bg} ${token.text}`}>
          {record.category || "Logins"}
        </span>

        {/* Hover quick actions (always reachable on touch/phone; hover on desktop; passwords NEVER in list DOM!) */}
        <div
          className="flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          {record.username && (
            <button
              type="button"
              onClick={onCopyUsername}
              title="Copy username"
              aria-label="Copy username"
              className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <Copy className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onCopyPassword}
            title="Copy password (fetched on demand; clipboard clears in 30s)"
            aria-label="Copy password"
            className="h-7 w-7 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 inline-flex items-center justify-center cursor-pointer"
          >
            <Key className="h-3 w-3" />
          </button>
          {parseWebsites(record.website).length > 0 && (
            <a
              href={toFullUrl(parseWebsites(record.website)[0])}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${parseWebsites(record.website)[0]}`}
              aria-label="Open website"
              className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="More actions"
              className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
            {menuOpen && (
              <div
                onMouseLeave={() => setMenuOpen(false)}
                className="absolute right-0 bottom-full mb-1 z-50 w-36 rounded-xl bg-slate-950 border border-slate-700 p-1 space-y-0.5 text-xs"
              >
                <button type="button" onClick={() => { setMenuOpen(false); onEdit() }} className="w-full px-2.5 py-1.5 rounded-lg text-left text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer">
                  <Edit className="h-3 w-3 text-cyan-300" /> Edit
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); onMove() }} className="w-full px-2.5 py-1.5 rounded-lg text-left text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer">
                  <FolderInput className="h-3 w-3 text-cyan-300" /> Move
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); onDuplicate() }} className="w-full px-2.5 py-1.5 rounded-lg text-left text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer">
                  <Copy className="h-3 w-3 text-sky-300" /> Duplicate
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); onToggleArchive() }} className="w-full px-2.5 py-1.5 rounded-lg text-left text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer">
                  <Archive className="h-3 w-3 text-slate-400" /> {record.is_archived || record.isArchived ? "Unarchive" : "Archive"}
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); onDelete() }} className="w-full px-2.5 py-1.5 rounded-lg text-left text-rose-300 hover:bg-rose-500/20 flex items-center gap-2 cursor-pointer">
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export interface VaultDesktopWorkspaceProps {
  passwords: any[]
  folders: any[]
  categories: string[]
  selectedFolder: string
  setSelectedFolder: (id: string) => void
  selectedRecord: any
  setSelectedRecord: (rec: any) => void
  searchQuery: string
  setSearchQuery: (q: string) => void
  categoryFilter: string
  setCategoryFilter: (cat: string) => void
  favoriteFilter: boolean
  setFavoriteFilter: (v: boolean) => void
  archivedFilter: boolean
  setArchivedFilter: (v: boolean) => void
  fetchItemDetails?: (id: string) => Promise<any>
  detailsLoader?: VaultDetailsLoader
  loaderVersion?: number
  updateItem: (id: string, item: any) => Promise<any>
  deleteItem: (id: string, type?: string) => Promise<any>
  onAddPassword: (folderId?: string) => void
  onAddFolder: (parentId?: string) => void
  onEditRecord: (id: string) => void
  onDuplicateRecord: (rec: any) => void
  onMoveRecord: (rec: any) => void
  onDeleteRecord: (id: string) => void
  onToggleFavorite: (id: string) => void
  onToggleArchive: (id: string) => void
  onOpenSecurityAudit: () => void
  onOpenDeleted: () => void
  onOpenHelp?: (targetId?: string) => void
  onBack?: () => void
}

export function VaultDesktopWorkspace({
  passwords,
  folders,
  categories,
  selectedFolder,
  setSelectedFolder,
  selectedRecord,
  setSelectedRecord,
  searchQuery,
  setSearchQuery,
  categoryFilter,
  setCategoryFilter,
  favoriteFilter,
  setFavoriteFilter,
  archivedFilter,
  setArchivedFilter,
  fetchItemDetails,
  detailsLoader,
  loaderVersion = 0,
  updateItem,
  deleteItem,
  onAddPassword,
  onAddFolder,
  onEditRecord,
  onDuplicateRecord,
  onMoveRecord,
  onDeleteRecord,
  onToggleFavorite,
  onToggleArchive,
  onOpenSecurityAudit,
  onOpenDeleted,
  onOpenHelp,
  onBack,
}: VaultDesktopWorkspaceProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const mainScrollRef = useRef<HTMLDivElement>(null)
  const loadMoreRef = useRef<HTMLDivElement>(null)
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [railCollapsed, setRailCollapsed] = useState(false)
  const [mobileRailOpen, setMobileRailOpen] = useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [expandedRailFolders, setExpandedRailFolders] = useState<Record<string, boolean>>({})
  const [smartFilter, setSmartFilter] = useState<"all" | "favorites" | "recent" | "archived">("all")
  const [viewMode, setViewMode] = useState<"cards" | "compact" | "table">("cards")
  const [sortBy, setSortBy] = useState<"az" | "za" | "updated" | "added">("az")
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable")
  const [visibleLimit, setVisibleLimit] = useState(80)
  const [activeAZLetter, setActiveAZLetter] = useState<string | null>(null)

  // Table view state
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [colMenuOpen, setColMenuOpen] = useState(false)
  const [visibleCols, setVisibleCols] = useState({
    username: true,
    website: true,
    category: true,
    folder: true,
    updated: true,
  })
  const [bulkMoveFolderId, setBulkMoveFolderId] = useState<string>("")
  const [showBulkMove, setShowBulkMove] = useState(false)

  // Persisted UI preferences (read in useEffect to avoid hydration mismatch)
  const [colorMode, setColorMode] = useState<VaultColorMode>("letter")
  const [showFoldersStrip, setShowFoldersStrip] = useState(false)
  const [showFavicons, setShowFavicons] = useState(true)
  const [viewportWidth, setViewportWidth] = useState(1440)

  useEffect(() => {
    setColorMode(readSavedVaultColorMode())
    try {
      const savedFolders = window.localStorage.getItem(SHOW_FOLDERS_STORAGE_KEY)
      if (savedFolders === "true") setShowFoldersStrip(true)
      const savedIcons = window.localStorage.getItem(SHOW_FAVICONS_STORAGE_KEY)
      if (savedIcons === "false") setShowFavicons(false)
    } catch {
      // ignore storage errors
    }
    const updateWidth = () => setViewportWidth(window.innerWidth)
    updateWidth()
    window.addEventListener("resize", updateWidth)
    return () => window.removeEventListener("resize", updateWidth)
  }, [])

  const handleChangeColorMode = (mode: VaultColorMode) => {
    setColorMode(mode)
    saveVaultColorMode(mode)
  }

  const handleToggleFoldersStrip = () => {
    setShowFoldersStrip((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SHOW_FOLDERS_STORAGE_KEY, String(next))
      } catch {}
      return next
    })
  }

  const handleToggleFavicons = () => {
    setShowFavicons((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SHOW_FAVICONS_STORAGE_KEY, String(next))
      } catch {}
      return next
    })
  }

  // Auto-hide Folder & Category columns in Table view when drawer is open and width < 1280px
  const narrowWithDrawer = Boolean(selectedRecord) && viewportWidth < 1280
  const effectiveCols = useMemo(
    () => ({
      ...visibleCols,
      folder: visibleCols.folder && !narrowWithDrawer,
      category: visibleCols.category && !narrowWithDrawer,
    }),
    [visibleCols, narrowWithDrawer]
  )

  // Details drawer state — read directly from shared per-record VaultDetailsLoader
  // (with a safe fallback loader instance so HMR/Fast Refresh never crashes if prop is briefly undefined)
  const fallbackLoaderRef = useRef<VaultDetailsLoader | null>(null)
  if (!detailsLoader && !fallbackLoaderRef.current) {
    fallbackLoaderRef.current = new VaultDetailsLoader({ fetcher: fetchItemDetails })
  }
  const activeLoader = detailsLoader ?? fallbackLoaderRef.current!
  const [fallbackTick, setFallbackTick] = useState(0)

  useEffect(() => {
    if (detailsLoader) return
    activeLoader.setFetcher(fetchItemDetails)
    const unsub = activeLoader.subscribe(() => setFallbackTick((v) => v + 1))
    return () => {
      unsub()
    }
  }, [detailsLoader, activeLoader, fetchItemDetails])

  useEffect(() => {
    if (detailsLoader) return
    activeLoader.select(selectedRecord?.id ?? null, selectedRecord)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailsLoader, activeLoader, selectedRecord?.id])

  const [passwordRevealed, setPasswordRevealed] = useState(false)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _tick = loaderVersion + fallbackTick
  const activeDetailState = activeLoader.getState(selectedRecord?.id)
  const drawerDetails = activeDetailState.status === "loaded" ? activeDetailState.data : null
  const isDetailLoaded = activeDetailState.status === "loaded" && Boolean(drawerDetails)
  const isDetailLoading = activeDetailState.status === "loading" || activeDetailState.status === "idle"
  const isDetailError = activeDetailState.status === "error"

  // Reset password reveal whenever active record id changes
  useEffect(() => {
    setPasswordRevealed(false)
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
  }, [selectedRecord?.id])

  // Sync deep links on mount (?folder=, ?view=, ?q=, ?record=)
  const hydratedDeepLinkRef = useRef(false)
  useEffect(() => {
    if (hydratedDeepLinkRef.current) return
    const f = searchParams?.get("folder")
    const v = searchParams?.get("view")
    const q = searchParams?.get("q")
    const recId = searchParams?.get("record")
    if (recId && passwords.length === 0) return // wait for list to hydrate before resolving ?record=
    hydratedDeepLinkRef.current = true
    if (f) setSelectedFolder(f)
    if (v === "cards" || v === "compact" || v === "table") setViewMode(v)
    if (q) setSearchQuery(q)
    if (recId) {
      const found = passwords.find((p) => p.id === recId)
      if (found) setSelectedRecord(found)
    }
  }, [searchParams, passwords, setSelectedFolder, setSearchQuery, setSelectedRecord])

  // Sync ?folder= to URL so Back works cleanly
  const selectFolderWithUrl = useCallback(
    (folderId: string) => {
      setSelectedFolder(folderId)
      setSmartFilter("all")
      setFavoriteFilter(false)
      setArchivedFilter(false)
      setMobileRailOpen(false)
      if (typeof window !== "undefined") {
        try {
          const url = new URL(window.location.href)
          if (folderId) url.searchParams.set("folder", folderId)
          else url.searchParams.delete("folder")
          router.push(url.pathname + url.search, { scroll: false })
        } catch {
          // ignore malformed URL
        }
      }
    },
    [router, setSelectedFolder, setFavoriteFilter, setArchivedFilter]
  )

  // Keyboard shortcuts: "/" focuses search, Esc closes drawer, ArrowUp/Down in Table view
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
      if (e.key === "/" && !inInput) {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if (e.key === "Escape" && selectedRecord) {
        setSelectedRecord(null)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selectedRecord, setSelectedRecord])

  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current)
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
    }
  }, [])

  const copySecretWithClear = useCallback((text: string, label: string, clearAfterSec = 30) => {
    if (!text) {
      toast.error(`No ${label.toLowerCase()} saved`)
      return
    }
    safeCopyToClipboard(text).then((ok) => {
      if (ok) {
        toast.success(`${label} copied (clipboard clears in ${clearAfterSec}s)`)
      } else {
        toast.error(`Unable to copy ${label.toLowerCase()} on this browser`)
      }
    })
    if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current)
    clipboardTimerRef.current = setTimeout(() => {
      safeCopyToClipboard("").catch(() => {})
    }, clearAfterSec * 1000)
  }, [])

  const handleCopyPasswordOnDemand = useCallback(
    async (rec: any) => {
      try {
        const full = await activeLoader.load(rec.id, rec)
        if (!full) {
          toast.error("Couldn't load password for this record")
          return
        }
        const secret = full.password || full.item_metadata?.password || ""
        copySecretWithClear(secret, "Password", 30)
      } catch {
        toast.error("Could not fetch password")
      }
    },
    [activeLoader, copySecretWithClear]
  )

  const handleRevealToggle = () => {
    if (!isDetailLoaded) return
    if (passwordRevealed) {
      setPasswordRevealed(false)
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
      return
    }
    setPasswordRevealed(true)
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
    revealTimerRef.current = setTimeout(() => {
      setPasswordRevealed(false)
    }, 15000)
  }

  // Stats computed strictly from already-loaded light projection (created_at, updated_at)
  const stats = useMemo(() => {
    const now = Date.now()
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000
    let activeCount = 0
    let favCount = 0
    let addedThisWeek = 0
    let recentCount = 0
    let archivedCount = 0
    for (const p of passwords) {
      const isArch = Boolean(p.is_archived || p.isArchived)
      if (isArch) {
        archivedCount++
      } else {
        activeCount++
        if (p.is_favorite || p.isFavorite) favCount++
        const createdTs = new Date(p.created_at || p.createdAt || 0).getTime()
        if (createdTs >= weekAgo) addedThisWeek++
        const updatedTs = new Date(p.updated_at || p.updatedAt || p.created_at || p.createdAt || 0).getTime()
        if (updatedTs >= weekAgo) recentCount++
      }
    }
    return { activeCount, foldersCount: folders.length, favCount, addedThisWeek, recentCount, archivedCount }
  }, [passwords, folders.length])

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])

  const folderRecordCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of passwords) {
      if (p.is_archived || p.isArchived) continue
      if (p.folder_id) map.set(p.folder_id, (map.get(p.folder_id) || 0) + 1)
    }
    return map
  }, [passwords])

  // Breadcrumbs for current folder
  const breadcrumbs = useMemo(() => {
    const chain: any[] = []
    let curId = selectedFolder
    let guard = 0
    while (curId && guard < 12) {
      const f = folderMap.get(curId)
      if (!f) break
      chain.unshift(f)
      curId = f.parent_id || ""
      guard++
    }
    return chain
  }, [selectedFolder, folderMap])

  const currentSubfolders = useMemo(
    () =>
      (folders || [])
        .filter((f) => (selectedFolder ? f.parent_id === selectedFolder : !f.parent_id))
        .sort((a, b) => String(a?.title || a?.name || "").localeCompare(String(b?.title || b?.name || ""))),
    [folders, selectedFolder]
  )

  // Filtered & sorted records (UI-only, zero mutation)
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000

    return (passwords || [])
      .filter((p) => {
        if (!p) return false
        const isArch = Boolean(p.is_archived || p.isArchived)
        if (smartFilter === "archived" || archivedFilter) {
          if (!isArch) return false
        } else {
          if (isArch) return false
        }
        if ((smartFilter === "favorites" || favoriteFilter) && !(p.is_favorite || p.isFavorite)) return false
        if (smartFilter === "recent") {
          const ts = new Date(p.updated_at || p.updatedAt || p.created_at || p.createdAt || 0).getTime()
          if (Number.isNaN(ts) || ts < weekAgo) return false
        }
        if (selectedFolder && !q) {
          if (p.folder_id !== selectedFolder) return false
        }
        if (categoryFilter !== "all" && !q) {
          if ((p.category || "Logins") !== categoryFilter) return false
        }
        if (q) {
          const hay = `${p.title || ""} ${p.username || ""} ${p.website || ""} ${p.category || ""}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === "za") return String(b?.title || "").localeCompare(String(a?.title || ""))
        if (sortBy === "updated") {
          return new Date(b.updated_at || b.updatedAt || b.created_at || 0).getTime() - new Date(a.updated_at || a.updatedAt || a.created_at || 0).getTime()
        }
        if (sortBy === "added") {
          return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        }
        return String(a?.title || "").localeCompare(String(b?.title || ""))
      })
  }, [passwords, smartFilter, archivedFilter, favoriteFilter, selectedFolder, categoryFilter, searchQuery, sortBy])

  // Reset chunked render limit on filter change
  useEffect(() => {
    setVisibleLimit(80)
  }, [smartFilter, selectedFolder, categoryFilter, searchQuery, sortBy, viewMode])

  // Chunked rendering auto-expand on scroll (600+ records stay silky smooth)
  useEffect(() => {
    const sentinel = loadMoreRef.current
    if (!sentinel || visibleLimit >= filteredRecords.length) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((v) => Math.min(filteredRecords.length, v + 80))
        }
      },
      { root: mainScrollRef.current, rootMargin: "300px" }
    )
    io.observe(sentinel)
    return () => io.disconnect()
  }, [visibleLimit, filteredRecords.length])

  const visibleRecords = useMemo(
    () => filteredRecords.slice(0, visibleLimit),
    [filteredRecords, visibleLimit]
  )

  const letterGroups = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const r of visibleRecords) {
      const k = getFirstLetterKey(r.title)
      const arr = map.get(k) || []
      arr.push(r)
      map.set(k, arr)
    }
    return Array.from(map.entries())
  }, [visibleRecords])

  const availableLettersSet = useMemo(() => {
    const set = new Set<string>()
    for (const r of filteredRecords) set.add(getFirstLetterKey(r.title))
    return set
  }, [filteredRecords])

  const jumpToLetter = useCallback(
    (letter: string) => {
      setActiveAZLetter(letter)
      // Ensure chunked list includes this letter
      const firstIdx = filteredRecords.findIndex((r) => getFirstLetterKey(r.title) === letter)
      if (firstIdx >= 0 && firstIdx >= visibleLimit) {
        setVisibleLimit(firstIdx + 60)
      }
      requestAnimationFrame(() => {
        const el = document.getElementById(`vault-letter-${letter}`)
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" })
      })
      setTimeout(() => setActiveAZLetter((cur) => (cur === letter ? null : cur)), 700)
    },
    [filteredRecords, visibleLimit]
  )

  // @dnd-kit drag record onto folder (tile or rail) with Undo toast
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over) return
    const activeId = String(active.id)
    const overId = String(over.id)
    if (!activeId.startsWith("record:") || !overId.startsWith("folder:")) return
    const recordId = activeId.slice("record:".length)
    const targetFolderId = overId.slice("folder:".length)
    const rec = passwords.find((p) => p.id === recordId)
    if (!rec || rec.folder_id === targetFolderId) return
    const prevFolderId = rec.folder_id || null
    const targetName = targetFolderId === "" ? "All Vault" : folderMap.get(targetFolderId)?.title || folderMap.get(targetFolderId)?.name || "folder"
    try {
      await updateItem(recordId, { folder_id: targetFolderId || null })
      toast.success(`Moved "${rec.title}" to ${targetName}`, {
        action: {
          label: "Undo",
          onClick: () => {
            updateItem(recordId, { folder_id: prevFolderId }).catch(() => {})
          },
        },
      })
    } catch {
      toast.error("Failed to move record")
    }
  }

  // Table view bulk actions
  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleBulkAction = async (action: "favorite" | "archive" | "delete" | "move", folderId?: string) => {
    if (checkedIds.length === 0) return
    if (action === "delete" && !window.confirm(`Move ${checkedIds.length} selected record(s) to Deleted?`)) return
    const ids = [...checkedIds]
    setCheckedIds([])
    for (const id of ids) {
      try {
        if (action === "favorite") await updateItem(id, { is_favorite: true, isFavorite: true })
        else if (action === "archive") await updateItem(id, { is_archived: true, isArchived: true })
        else if (action === "move") await updateItem(id, { folder_id: folderId || null })
        else if (action === "delete") await deleteItem(id)
      } catch {}
    }
    toast.success(`Updated ${ids.length} record(s)`)
    setShowBulkMove(false)
  }

  // Render recursive folder tree in left rail
  const renderRailFolderTree = (parentId: string | null, depth = 0) => {
    const list = folders
      .filter((f) => (parentId ? f.parent_id === parentId : !f.parent_id))
      .sort((a, b) => (a.title || a.name || "").localeCompare(b.title || b.name || ""))
    if (list.length === 0) return null
    return list.map((f) => {
      const subCount = folders.filter((sf) => sf.parent_id === f.id).length
      const recCount = folderRecordCounts.get(f.id) || 0
      const isOpen = Boolean(expandedRailFolders[f.id])
      const isSelected = selectedFolder === f.id
      const folderVisual = getFolderVisualStyle(f)
      return (
        <div key={f.id}>
          <DroppableFolderItem folderId={f.id} className="rounded-xl">
            <div
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className={`pr-2 py-1.5 rounded-xl flex items-center justify-between gap-1 text-xs cursor-pointer transition-colors ${
                isSelected ? "bg-cyan-500/15 text-white border border-cyan-500/30" : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
              onClick={() => selectFolderWithUrl(f.id)}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {subCount > 0 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedRailFolders((p) => ({ ...p, [f.id]: !p[f.id] }))
                    }}
                    className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  </button>
                ) : (
                  <span className="w-4 shrink-0" />
                )}
                {isSelected ? (
                  <FolderOpen
                    className={`h-3.5 w-3.5 shrink-0 ${folderVisual.customHex ? "" : folderVisual.token.iconText}`}
                    style={folderVisual.customHex ? { color: folderVisual.customHex } : undefined}
                  />
                ) : (
                  <Folder
                    className={`h-3.5 w-3.5 shrink-0 ${folderVisual.customHex ? "" : folderVisual.token.iconText}`}
                    style={folderVisual.customHex ? { color: folderVisual.customHex } : undefined}
                  />
                )}
                <span className="truncate font-semibold">{f.title || f.name}</span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono shrink-0">{recCount}</span>
            </div>
          </DroppableFolderItem>
          {isOpen && renderRailFolderTree(f.id, depth + 1)}
        </div>
      )
    })
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="flex w-full h-full min-h-[calc(100vh-80px)] gap-3 relative">
        {/* MOBILE / TABLET SLIDE-OVER RAIL (<1024px) */}
        {mobileRailOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setMobileRailOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-slate-950 border-r border-white/15 flex flex-col overflow-hidden shadow-2xl">
              <div className="p-3 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ModuleIcon id="passwords" size={18} />
                  <span className="text-xs font-black uppercase tracking-wider text-white truncate">Vault Filters &amp; Folders</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileRailOpen(false)}
                  aria-label="Close Vault sidebar"
                  className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-4 custom-scrollbar">
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-black uppercase tracking-widest text-slate-500">Smart Filters</div>
                  {(
                    [
                      { id: "all", label: "All records", count: stats.activeCount, icon: LayoutGrid, color: "text-cyan-300" },
                      { id: "favorites", label: "Favorites", count: stats.favCount, icon: Star, color: "text-amber-300" },
                      { id: "recent", label: "Recent (7d)", count: stats.recentCount, icon: Clock, color: "text-sky-300" },
                      { id: "archived", label: "Archived", count: stats.archivedCount, icon: Archive, color: "text-slate-400" },
                    ] as const
                  ).map((sf) => {
                    const active = smartFilter === sf.id && !selectedFolder
                    const Icon = sf.icon
                    return (
                      <button
                        key={`mob-${sf.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedFolder("")
                          setSmartFilter(sf.id)
                          setFavoriteFilter(sf.id === "favorites")
                          setArchivedFilter(sf.id === "archived")
                          setMobileRailOpen(false)
                        }}
                        className={`w-full px-2.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                          active ? "bg-cyan-500/15 text-white border border-cyan-500/30" : "text-slate-300 hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Icon className={`h-3.5 w-3.5 ${sf.color} shrink-0`} />
                          <span>{sf.label}</span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{sf.count}</span>
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileRailOpen(false)
                      onOpenDeleted()
                    }}
                    className="w-full px-2.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                      <span>Deleted</span>
                    </span>
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="px-2 flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                      Folders ({folders.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileRailOpen(false)
                        onAddFolder(selectedFolder || undefined)
                      }}
                      className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                      aria-label="New folder"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectFolderWithUrl("")}
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-xs font-semibold cursor-pointer ${
                      !selectedFolder && smartFilter === "all"
                        ? "bg-white/10 text-white"
                        : "text-slate-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <span>All Folders</span>
                    <span className="text-[10px] font-mono">{stats.activeCount}</span>
                  </button>
                  <div className="space-y-0.5">{renderRailFolderTree(null, 0)}</div>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* DESKTOP LEFT RAIL: Smart filters + Collapsible Folder tree (1024px+) */}
        <aside
          className={`hidden lg:flex ${
            railCollapsed ? "w-14" : "w-64"
          } shrink-0 rounded-2xl bg-slate-900/85 border border-white/10 flex-col overflow-hidden transition-all`}
        >
          <div className="p-2.5 border-b border-white/10 flex items-center justify-between gap-2">
            {!railCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <ModuleIcon id="passwords" size={18} />
                <span className="text-xs font-black uppercase tracking-wider text-white truncate">Vault</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setRailCollapsed((v) => !v)}
              title={railCollapsed ? "Expand Vault sidebar" : "Collapse Vault sidebar"}
              className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 inline-flex items-center justify-center cursor-pointer mx-auto"
              aria-label={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {railCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          {!railCollapsed && (
            <div className="flex-1 overflow-y-auto p-2 space-y-4 custom-scrollbar">
              {/* Smart Filters */}
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-black uppercase tracking-widest text-slate-500">Smart Filters</div>
                {(
                  [
                    { id: "all", label: "All records", count: stats.activeCount, icon: LayoutGrid, color: "text-cyan-300" },
                    { id: "favorites", label: "Favorites", count: stats.favCount, icon: Star, color: "text-amber-300" },
                    { id: "recent", label: "Recent (7d)", count: stats.recentCount, icon: Clock, color: "text-sky-300" },
                    { id: "archived", label: "Archived", count: stats.archivedCount, icon: Archive, color: "text-slate-400" },
                  ] as const
                ).map((sf) => {
                  const active = smartFilter === sf.id && !selectedFolder
                  const Icon = sf.icon
                  return (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => {
                        setSelectedFolder("")
                        setSmartFilter(sf.id)
                        setFavoriteFilter(sf.id === "favorites")
                        setArchivedFilter(sf.id === "archived")
                      }}
                      className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                        active ? "bg-blue-600/25 text-white border border-blue-500/40" : "text-slate-300 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className={`h-3.5 w-3.5 ${sf.color} shrink-0`} />
                        <span>{sf.label}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{sf.count}</span>
                    </button>
                  )
                })}
                <button
                  type="button"
                  onClick={onOpenDeleted}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    <span>Deleted</span>
                  </span>
                </button>
              </div>

              {/* Folders Tree */}
              <div className="space-y-1">
                <div className="px-2 flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Folders ({folders.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddFolder(selectedFolder || undefined)}
                    title="New folder"
                    className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="New folder"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <DroppableFolderItem folderId="" className="rounded-xl">
                  <button
                    type="button"
                    onClick={() => selectFolderWithUrl("")}
                    className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs font-semibold cursor-pointer ${
                      !selectedFolder && smartFilter === "all"
                        ? "bg-white/10 text-white"
                        : "text-slate-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <span>All Folders</span>
                    <span className="text-[10px] font-mono">{stats.activeCount}</span>
                  </button>
                </DroppableFolderItem>
                <div className="space-y-0.5">{renderRailFolderTree(null, 0)}</div>
              </div>
            </div>
          )}
        </aside>

        {/* MAIN AREA */}
        <div className="flex-1 min-w-0 flex flex-col relative">
          {/* Header + Stat Strip (compact 2-row layout on phone/tablet; full layout on desktop) */}
          <div className="shrink-0 pb-2 lg:pb-3 space-y-2">
            {/* Row 1: Back + Folders + Vault title + Help (+ quick add buttons on phone/tablet; full stat strip on desktop) */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => router.push("/?page=dashboard")}
                  title="Go directly to Dashboard"
                  aria-label="Dashboard"
                  className="h-9 px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 hover:text-white inline-flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer shrink-0 transition-colors"
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0" />
                  <span>Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileRailOpen(true)}
                  aria-label="Open Vault filters and folders"
                  className="lg:hidden h-9 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-cyan-300 inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                  <span>Folders</span>
                </button>
                <h1 className="text-lg lg:text-xl font-black text-white tracking-tight truncate">Vault</h1>
                {onOpenHelp && (
                  <button
                    type="button"
                    onClick={() => onOpenHelp("passwords")}
                    title="Vault Help Guide"
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                    aria-label="Vault Help"
                  >
                    <HelpCircle className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Phone/Tablet compact Add buttons on Row 1 so toolbar stays 1 line */}
              <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onAddFolder(selectedFolder || undefined)}
                  title="New folder"
                  aria-label="New folder"
                  className="h-9 w-9 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 inline-flex items-center justify-center cursor-pointer"
                >
                  <FolderPlus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddPassword(selectedFolder || undefined)}
                  className="h-9 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Password
                </button>
              </div>

              {/* Desktop Stat Strip (clickable to filter, proper plurals) */}
              <div className="hidden lg:flex items-center gap-1.5 flex-wrap text-xs">
                <button
                  type="button"
                  onClick={() => { setSelectedFolder(""); setSmartFilter("all"); setFavoriteFilter(false); setArchivedFilter(false) }}
                  className="px-2.5 py-1 rounded-xl bg-slate-900 border border-white/10 hover:border-cyan-500/35 text-slate-200 font-semibold cursor-pointer"
                >
                  <strong className="text-white">{stats.activeCount}</strong> {stats.activeCount === 1 ? "Record" : "Records"}
                </button>
                <button
                  type="button"
                  onClick={() => selectFolderWithUrl("")}
                  className="px-2.5 py-1 rounded-xl bg-cyan-500/15 border border-cyan-500/30 hover:border-cyan-400/50 text-cyan-200 font-semibold cursor-pointer"
                >
                  <strong className="text-cyan-100">{stats.foldersCount}</strong> {stats.foldersCount === 1 ? "Folder" : "Folders"}
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedFolder(""); setSmartFilter("favorites"); setFavoriteFilter(true); setArchivedFilter(false) }}
                  className="px-2.5 py-1 rounded-xl bg-slate-900 border border-white/10 hover:border-cyan-500/35 text-slate-200 font-semibold cursor-pointer"
                >
                  <strong className="text-amber-300">{stats.favCount}</strong> {stats.favCount === 1 ? "Favorite" : "Favorites"}
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedFolder(""); setSmartFilter("recent"); setFavoriteFilter(false); setArchivedFilter(false) }}
                  className="px-2.5 py-1 rounded-xl bg-slate-900 border border-white/10 hover:border-cyan-500/35 text-slate-200 font-semibold cursor-pointer"
                >
                  <strong className="text-sky-300">{stats.addedThisWeek}</strong> Added this week
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedFolder(""); setSmartFilter("archived"); setFavoriteFilter(false); setArchivedFilter(true) }}
                  className="px-2.5 py-1 rounded-xl bg-slate-900 border border-white/10 hover:border-white/25 text-slate-300 font-semibold cursor-pointer"
                >
                  <strong>{stats.archivedCount}</strong> Archived
                </button>
                <button
                  type="button"
                  onClick={onOpenSecurityAudit}
                  className="px-2.5 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Shield className="h-3.5 w-3.5" /> Run Security Audit
                </button>
              </div>
            </div>

            {/* Row 2: Sticky Toolbar — single tight line on phone/tablet (Search + View icons + Filters toggle); full controls inline on desktop */}
            <div className="p-1.5 lg:p-2 rounded-2xl bg-slate-900/90 border border-white/10 space-y-2 sticky top-0 z-20 backdrop-blur-md">
              <div className="flex items-center gap-1.5 lg:gap-2 lg:flex-wrap">
                <div className="relative flex-1 min-w-0 lg:min-w-[200px]">
                  <Search className="h-3.5 w-3.5 lg:h-4 lg:w-4 text-slate-400 absolute left-2.5 lg:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Vault..."
                    className="w-full h-9 pl-8 lg:pl-9 pr-7 rounded-xl bg-slate-950 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* View switch: compact icons on phone, icons + labels on desktop */}
                <div className="inline-flex rounded-xl bg-slate-950 border border-white/10 p-0.5 shrink-0">
                  {(
                    [
                      { id: "cards", label: "Cards", icon: LayoutGrid },
                      { id: "compact", label: "Compact", icon: List },
                      { id: "table", label: "Table", icon: TableIcon },
                    ] as const
                  ).map((vm) => {
                    const Icon = vm.icon
                    const active = viewMode === vm.id
                    return (
                      <button
                        key={vm.id}
                        type="button"
                        title={vm.label}
                        aria-label={`${vm.label} view`}
                        onClick={() => setViewMode(vm.id)}
                        className={`h-8 px-2 lg:px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          active ? "bg-cyan-600 text-white" : "text-slate-400 hover:text-white"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span className="hidden lg:inline">{vm.label}</span>
                      </button>
                    )
                  })}
                </div>

                {/* Phone/Tablet Filters & Options drawer toggle */}
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  aria-expanded={mobileFiltersOpen}
                  title="Filters, sort & display options"
                  className={`lg:hidden h-9 px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                    mobileFiltersOpen || categoryFilter !== "all" || smartFilter !== "all"
                      ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                      : "bg-slate-950 border-white/10 text-slate-300"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Options</span>
                </button>

                {/* Desktop-only inline toolbar controls */}
                <div className="hidden lg:contents">
                  {/* Sort */}
                  <select
                    aria-label="Sort Vault"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="h-9 px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-200"
                  >
                    <option value="az">Sort: A–Z</option>
                    <option value="za">Sort: Z–A</option>
                    <option value="updated">Sort: Recently updated</option>
                    <option value="added">Sort: Recently added</option>
                  </select>

                  {/* Category filter */}
                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-200"
                  >
                    <option value="all">All categories</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  {/* Vault colors setting */}
                  <div
                    title="Vault colors: By letter (default), By category, or Single accent (cyan)"
                    className="inline-flex items-center gap-1 h-9 px-2 rounded-xl bg-slate-950 border border-white/10"
                  >
                    <Palette className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    <select
                      aria-label="Vault colors"
                      value={colorMode}
                      onChange={(e) => handleChangeColorMode(e.target.value as VaultColorMode)}
                      className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                    >
                      <option value="letter" className="bg-slate-950">Colors: By letter</option>
                      <option value="category" className="bg-slate-950">Colors: By category</option>
                      <option value="accent" className="bg-slate-950">Colors: Cyan accent</option>
                    </select>
                  </div>

                  {/* Show website icons toggle (routed via /api/vault-favicon with 30-day cache) */}
                  <button
                    type="button"
                    onClick={handleToggleFavicons}
                    title="Show website icons: fetched through our server proxy with 30-day caching (browser never contacts third parties). Turn Off to show letter avatars only."
                    className={`h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showFavicons
                        ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                        : "bg-slate-950 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Icons: {showFavicons ? "On" : "Off"}</span>
                  </button>

                  {/* Density */}
                  {viewMode !== "table" && (
                    <button
                      type="button"
                      onClick={() => setDensity((d) => (d === "comfortable" ? "compact" : "comfortable"))}
                      title="Toggle Comfortable vs Compact (44px single-line rows)"
                      className={`h-9 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        density === "compact"
                          ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                          : "bg-slate-950 border-white/10 text-slate-300 hover:text-white"
                      }`}
                    >
                      {density === "compact" ? "Compact" : "Comfortable"}
                    </button>
                  )}

                  {/* Column visibility menu (Table view) */}
                  {viewMode === "table" && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setColMenuOpen((v) => !v)}
                        className="h-9 px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Columns className="h-3.5 w-3.5" /> Columns
                      </button>
                      {colMenuOpen && (
                        <div
                          onMouseLeave={() => setColMenuOpen(false)}
                          className="absolute right-0 top-full mt-1 z-40 w-44 rounded-xl bg-slate-950 border border-slate-700 p-2 space-y-1 text-xs"
                        >
                          {(Object.keys(visibleCols) as Array<keyof typeof visibleCols>).map((col) => (
                            <label key={col} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-white/5 cursor-pointer capitalize text-slate-200">
                              <input
                                type="checkbox"
                                checked={visibleCols[col]}
                                onChange={(e) => setVisibleCols((p) => ({ ...p, [col]: e.target.checked }))}
                                className="accent-cyan-500"
                              />
                              <span>{col}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onAddFolder(selectedFolder || undefined)}
                    className="h-9 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-cyan-300" /> + Folder
                  </button>

                  <button
                    type="button"
                    onClick={() => onAddPassword(selectedFolder || undefined)}
                    className="h-9 px-3.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" /> + Password
                  </button>
                </div>
              </div>

              {/* Phone/Tablet collapsible Options panel (collapsed by default so cards start high up!) */}
              {mobileFiltersOpen && (
                <div className="lg:hidden pt-2 border-t border-white/10 space-y-2">
                  {/* Compact stat & filter chips */}
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                    <button
                      type="button"
                      onClick={() => { setSelectedFolder(""); setSmartFilter("all"); setFavoriteFilter(false); setArchivedFilter(false); setMobileFiltersOpen(false) }}
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-white/10 text-slate-200 font-semibold cursor-pointer"
                    >
                      <strong className="text-white">{stats.activeCount}</strong> {stats.activeCount === 1 ? "Record" : "Records"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMobileFiltersOpen(false); setMobileRailOpen(true) }}
                      className="px-2 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 font-semibold cursor-pointer"
                    >
                      <strong className="text-cyan-100">{stats.foldersCount}</strong> {stats.foldersCount === 1 ? "Folder" : "Folders"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSelectedFolder(""); setSmartFilter("favorites"); setFavoriteFilter(true); setArchivedFilter(false); setMobileFiltersOpen(false) }}
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-white/10 text-slate-200 font-semibold cursor-pointer"
                    >
                      <strong className="text-amber-300">{stats.favCount}</strong> {stats.favCount === 1 ? "Favorite" : "Favorites"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSelectedFolder(""); setSmartFilter("recent"); setFavoriteFilter(false); setArchivedFilter(false); setMobileFiltersOpen(false) }}
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-white/10 text-slate-200 font-semibold cursor-pointer"
                    >
                      <strong className="text-sky-300">{stats.addedThisWeek}</strong> Added 7d
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSelectedFolder(""); setSmartFilter("archived"); setFavoriteFilter(false); setArchivedFilter(true); setMobileFiltersOpen(false) }}
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-white/10 text-slate-300 font-semibold cursor-pointer"
                    >
                      <strong>{stats.archivedCount}</strong> Archived
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMobileFiltersOpen(false); onOpenSecurityAudit() }}
                      className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Shield className="h-3 w-3" /> Audit
                    </button>
                  </div>

                  {/* Tight 2-col controls grid */}
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <select
                      aria-label="Sort Vault"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200"
                    >
                      <option value="az">Sort: A–Z</option>
                      <option value="za">Sort: Z–A</option>
                      <option value="updated">Sort: Updated</option>
                      <option value="added">Sort: Added</option>
                    </select>
                    <select
                      aria-label="Filter by category"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200"
                    >
                      <option value="all">All categories</option>
                      {categories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Vault colors"
                      value={colorMode}
                      onChange={(e) => handleChangeColorMode(e.target.value as VaultColorMode)}
                      className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-slate-200"
                    >
                      <option value="letter">Colors: By letter</option>
                      <option value="category">Colors: By category</option>
                      <option value="accent">Colors: Cyan</option>
                    </select>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleFavicons}
                        className={`flex-1 h-8 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                          showFavicons
                            ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                            : "bg-slate-950 border-white/10 text-slate-400"
                        }`}
                      >
                        <Globe className="h-3 w-3" /> {showFavicons ? "Icons On" : "Icons Off"}
                      </button>
                      {viewMode !== "table" && (
                        <button
                          type="button"
                          onClick={() => setDensity((d) => (d === "comfortable" ? "compact" : "comfortable"))}
                          className={`flex-1 h-8 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            density === "compact"
                              ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                              : "bg-slate-950 border-white/10 text-slate-300"
                          }`}
                        >
                          {density === "compact" ? "Compact" : "Comfy"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Scrollable Main Content + Right A-Z Ruler */}
          <div className="flex-1 min-h-0 flex relative">
            <div
              id="vault-main-scroll"
              ref={mainScrollRef}
              data-scroll-container="true"
              className="flex-1 overflow-y-auto pr-10 pb-20 space-y-4 custom-scrollbar"
            >
              {/* Breadcrumbs (when inside a folder) */}
              {selectedFolder && (
                <div className="flex items-center gap-1.5 text-xs text-slate-400 flex-wrap">
                  <button
                    type="button"
                    onClick={() => selectFolderWithUrl("")}
                    className="hover:text-white font-semibold cursor-pointer"
                  >
                    All Vault
                  </button>
                  {breadcrumbs.map((b) => (
                    <React.Fragment key={b.id}>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
                      <button
                        type="button"
                        onClick={() => selectFolderWithUrl(b.id)}
                        className={`font-semibold cursor-pointer ${
                          b.id === selectedFolder ? "text-white" : "hover:text-white"
                        }`}
                      >
                        {b.title || b.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}

              {/* Inside a folder: show subfolder tiles above current folder's records */}
              {selectedFolder && !searchQuery.trim() && currentSubfolders.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Subfolders ({currentSubfolders.length})
                  </div>
                  <div
                    className="grid gap-2.5"
                    style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}
                  >
                    {currentSubfolders.map((f) => {
                      const recCount = folderRecordCounts.get(f.id) || 0
                      const subCount = folders.filter((sf) => sf.parent_id === f.id).length
                      const fv = getFolderVisualStyle(f)
                      return (
                        <DroppableFolderItem key={f.id} folderId={f.id} className="rounded-2xl">
                          <button
                            type="button"
                            onClick={() => selectFolderWithUrl(f.id)}
                            className={`w-full p-3 rounded-2xl bg-slate-900/80 hover:bg-slate-900 border ${fv.token.border} text-left flex items-center gap-3 transition-colors cursor-pointer`}
                          >
                            <div
                              className={`h-9 w-9 rounded-xl border ${fv.token.bg} ${fv.token.border} ${fv.customHex ? "" : fv.token.iconText} flex items-center justify-center shrink-0`}
                              style={fv.customHex ? { color: fv.customHex } : undefined}
                            >
                              <Folder className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{f.title || f.name}</div>
                              <div className="text-[10px] text-slate-400">
                                {recCount} {recCount === 1 ? "record" : "records"}
                                {subCount > 0 ? ` • ${subCount} ${subCount === 1 ? "folder" : "folders"}` : ""}
                              </div>
                            </div>
                          </button>
                        </DroppableFolderItem>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Table View Bulk Bar */}
              {viewMode === "table" && checkedIds.length > 0 && (
                <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-cyan-200">{checkedIds.length} selected</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button type="button" onClick={() => setShowBulkMove((v) => !v)} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer">
                      Move
                    </button>
                    <button type="button" onClick={() => handleBulkAction("favorite")} className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 font-semibold cursor-pointer">
                      Favorite
                    </button>
                    <button type="button" onClick={() => handleBulkAction("archive")} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 font-semibold cursor-pointer">
                      Archive
                    </button>
                    <button type="button" onClick={() => handleBulkAction("delete")} className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 font-semibold cursor-pointer">
                      Delete
                    </button>
                    <button type="button" onClick={() => setCheckedIds([])} className="px-2 py-1 text-slate-400 hover:text-white cursor-pointer">
                      Clear
                    </button>
                  </div>
                  {showBulkMove && (
                    <div className="w-full flex items-center gap-2 pt-1">
                      <select
                        value={bulkMoveFolderId}
                        onChange={(e) => setBulkMoveFolderId(e.target.value)}
                        className="h-8 px-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                      >
                        <option value="">No folder (Root)</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>{f.title || f.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleBulkAction("move", bulkMoveFolderId)}
                        className="h-8 px-3 rounded-lg bg-cyan-600 text-white font-bold cursor-pointer"
                      >
                        Move here
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Records FIRST: Empty / Table / Cards-Compact grouped by sticky letter */}
              {filteredRecords.length === 0 ? (
                <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-white/10 text-center space-y-2">
                  <Key className="h-8 w-8 text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-300">No Vault records match this view.</p>
                </div>
              ) : viewMode === "table" ? (
                <div className="rounded-2xl border border-white/10 bg-slate-900/80 overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-950 border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="p-2.5 w-8">
                          <input
                            type="checkbox"
                            checked={visibleRecords.length > 0 && visibleRecords.every((r) => checkedIds.includes(r.id))}
                            onChange={(e) =>
                              setCheckedIds(e.target.checked ? visibleRecords.map((r) => r.id) : [])
                            }
                            className="accent-cyan-500"
                          />
                        </th>
                        <th className="p-2.5 cursor-pointer hover:text-white" onClick={() => setSortBy(sortBy === "az" ? "za" : "az")}>
                          <span className="inline-flex items-center gap-1">
                            Name {sortBy === "az" ? <ArrowUp className="h-3 w-3" /> : sortBy === "za" ? <ArrowDown className="h-3 w-3" /> : null}
                          </span>
                        </th>
                        {effectiveCols.username && <th className="p-2.5">Username</th>}
                        {effectiveCols.website && <th className="p-2.5">Website</th>}
                        {effectiveCols.category && <th className="p-2.5">Category</th>}
                        {effectiveCols.folder && <th className="p-2.5">Folder</th>}
                        {effectiveCols.updated && (
                          <th className="p-2.5 cursor-pointer hover:text-white" onClick={() => setSortBy("updated")}>
                            Updated
                          </th>
                        )}
                        <th className="p-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {visibleRecords.map((r, idx) => {
                        const isSel = selectedRecord?.id === r.id
                        const folderName = r.folder_id ? folderMap.get(r.folder_id)?.title || folderMap.get(r.folder_id)?.name || "—" : "—"
                        return (
                          <tr
                            key={r.id}
                            tabIndex={0}
                            onClick={() => setSelectedRecord(r)}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowDown" && idx < visibleRecords.length - 1) {
                                e.preventDefault()
                                setSelectedRecord(visibleRecords[idx + 1])
                              } else if (e.key === "ArrowUp" && idx > 0) {
                                e.preventDefault()
                                setSelectedRecord(visibleRecords[idx - 1])
                              }
                            }}
                            className={`group cursor-pointer transition-colors ${
                              isSel ? "bg-cyan-500/15" : "hover:bg-white/[0.04]"
                            }`}
                          >
                            <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={checkedIds.includes(r.id)}
                                onChange={() => toggleCheck(r.id)}
                                className="accent-cyan-500"
                              />
                            </td>
                            <td className="p-2.5 font-bold text-white">
                              <div className="flex items-center gap-2 min-w-0">
                                <RecordAvatar
                                  title={r.title}
                                  website={r.website}
                                  category={r.category}
                                  colorMode={colorMode}
                                  showFavicons={showFavicons}
                                  size="sm"
                                />
                                <span className="truncate max-w-[200px]">{r.title}</span>
                              </div>
                            </td>
                            {effectiveCols.username && <td className="p-2.5 text-slate-300 truncate max-w-[160px]">{r.username || "—"}</td>}
                            {effectiveCols.website && <td className="p-2.5 text-slate-400 truncate max-w-[160px]">{extractDomain(r.website) || "—"}</td>}
                            {effectiveCols.category && <td className="p-2.5 text-slate-300">{r.category || "Logins"}</td>}
                            {effectiveCols.folder && <td className="p-2.5 text-slate-400">{folderName}</td>}
                            {effectiveCols.updated && (
                              <td className="p-2.5 text-slate-500 font-mono">
                                {r.updated_at || r.updatedAt || r.created_at ? new Date(r.updated_at || r.updatedAt || r.created_at).toLocaleDateString() : "—"}
                              </td>
                            )}
                            <td className="p-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button type="button" onClick={() => handleCopyPasswordOnDemand(r)} title="Copy password" className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 cursor-pointer">
                                  <Key className="h-3.5 w-3.5" />
                                </button>
                                <button type="button" onClick={() => onEditRecord(r.id)} title="Edit" className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer">
                                  <Edit className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-4">
                  {letterGroups.map(([letter, items]) => {
                    const headingToken = getVaultLetterHeadingToken(colorMode, letter)
                    const isCompactGrid = viewMode === "compact" || density === "compact"
                    return (
                      <section key={letter} id={`vault-letter-${letter}`} className="space-y-2">
                        <div className={`sticky top-0 z-10 py-1 px-2.5 rounded-lg bg-slate-950/95 backdrop-blur-sm border ${headingToken.headingBorder} flex items-center justify-between`}>
                          <span className={`text-xs font-black ${headingToken.headingText}`}>{letter}</span>
                          <span className="text-[10px] text-slate-400 font-mono">{items.length}</span>
                        </div>
                        <div
                          className={
                            isCompactGrid
                              ? "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2"
                              : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-2.5"
                          }
                        >
                          {items.map((rec) => (
                            <DraggableRecordCard
                              key={rec.id}
                              record={rec}
                              isSelected={selectedRecord?.id === rec.id}
                              compact={isCompactGrid}
                              colorMode={colorMode}
                              showFavicons={showFavicons}
                              onSelect={() => setSelectedRecord(rec)}
                              onCopyUsername={() => {
                                safeCopyToClipboard(rec.username || "").then((ok) => {
                                  if (ok) toast.success("Username copied")
                                  else toast.error("Unable to copy username on this browser")
                                })
                              }}
                              onCopyPassword={() => handleCopyPasswordOnDemand(rec)}
                              onToggleFavorite={() => onToggleFavorite(rec.id)}
                              onEdit={() => onEditRecord(rec.id)}
                              onMove={() => onMoveRecord(rec)}
                              onDuplicate={() => onDuplicateRecord(rec)}
                              onToggleArchive={() => onToggleArchive(rec.id)}
                              onDelete={() => onDeleteRecord(rec.id)}
                            />
                          ))}
                        </div>
                      </section>
                    )
                  })}
                </div>
              )}

              {/* Chunked loading sentinel */}
              {visibleLimit < filteredRecords.length && (
                <div ref={loadMoreRef} className="py-4 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => Math.min(filteredRecords.length, v + 100))}
                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Showing {visibleLimit} of {filteredRecords.length} — Load more
                  </button>
                </div>
              )}

              {/* All records / Favorites / Recent / Archived / Search: collapsed Folders (N) strip below records */}
              {(!selectedFolder || Boolean(searchQuery.trim())) && folders.length > 0 && (
                <div className="rounded-2xl bg-slate-900/75 border border-cyan-500/30 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-cyan-200">
                      <Folder className="h-4 w-4 text-cyan-300" />
                      <span>Folders ({folders.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleFoldersStrip}
                      className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-[11px] font-bold text-cyan-200 cursor-pointer"
                    >
                      {showFoldersStrip ? "Hide folders" : "Show folders"}
                    </button>
                  </div>
                  {showFoldersStrip && (
                    <div
                      className="grid gap-2.5 pt-1"
                      style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}
                    >
                      {folders
                        .filter((f) => !f.parent_id)
                        .sort((a, b) => (a.title || a.name || "").localeCompare(b.title || b.name || ""))
                        .map((f) => {
                          const recCount = folderRecordCounts.get(f.id) || 0
                          const subCount = folders.filter((sf) => sf.parent_id === f.id).length
                          const fv = getFolderVisualStyle(f)
                          return (
                            <DroppableFolderItem key={f.id} folderId={f.id} className="rounded-2xl">
                              <button
                                type="button"
                                onClick={() => selectFolderWithUrl(f.id)}
                                className={`w-full p-3 rounded-2xl bg-slate-950/80 hover:bg-slate-900 border ${fv.token.border} text-left flex items-center gap-3 transition-colors cursor-pointer`}
                              >
                                <div
                                  className={`h-9 w-9 rounded-xl border ${fv.token.bg} ${fv.token.border} ${fv.customHex ? "" : fv.token.iconText} flex items-center justify-center shrink-0`}
                                  style={fv.customHex ? { color: fv.customHex } : undefined}
                                >
                                  <Folder className="h-5 w-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-white truncate">{f.title || f.name}</div>
                                  <div className="text-[10px] text-slate-400">
                                    {recCount} {recCount === 1 ? "record" : "records"}
                                    {subCount > 0 ? ` • ${subCount} ${subCount === 1 ? "folder" : "folders"}` : ""}
                                  </div>
                                </div>
                              </button>
                            </DroppableFolderItem>
                          )
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* A-Z RULER on right edge of main area (touch + pointer drag) */}
            <div
              data-vault-az-ruler="true"
              className="absolute right-0 top-2 bottom-4 z-20 flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-full bg-slate-950/90 border border-white/10 select-none touch-none"
              onPointerMove={(e) => {
                if (e.buttons !== 1) return
                const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
                const letter = el?.dataset?.azLetter
                if (letter && availableLettersSet.has(letter)) jumpToLetter(letter)
              }}
              onTouchMove={(e) => {
                const touch = e.touches[0]
                if (!touch) return
                const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null
                const letter = el?.dataset?.azLetter
                if (letter && availableLettersSet.has(letter)) jumpToLetter(letter)
              }}
            >
              {AZ_LETTERS.map((letter) => {
                const has = availableLettersSet.has(letter)
                const isActive = activeAZLetter === letter
                const letterToken = getVaultLetterHeadingToken(colorMode, letter)
                return (
                  <button
                    key={letter}
                    type="button"
                    data-az-letter={letter}
                    disabled={!has}
                    onClick={() => has && jumpToLetter(letter)}
                    className={`w-5 h-4 text-[10px] font-black rounded flex items-center justify-center transition-colors ${
                      isActive
                        ? `${letterToken.rulerActiveBg} ${letterToken.rulerActiveText} scale-110`
                        : has
                          ? "text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                          : "text-slate-700 cursor-default"
                    }`}
                  >
                    {letter}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* DETAILS DRAWER: 380px right side panel on desktop (lg:), full slide-over sheet on phone/tablet (<lg) */}
        {selectedRecord && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end lg:static lg:inset-auto lg:z-auto lg:bg-transparent lg:backdrop-blur-none lg:block lg:shrink-0">
            <aside className="w-full max-w-md lg:max-w-none lg:w-[380px] h-full lg:h-full lg:rounded-2xl bg-slate-900/95 border-l lg:border border-white/15 flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-white/10 flex items-start justify-between gap-2 bg-slate-950/80">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <RecordAvatar
                  title={selectedRecord.title}
                  website={selectedRecord.website}
                  category={selectedRecord.category}
                  colorMode={colorMode}
                  showFavicons={showFavicons}
                />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black text-white leading-snug break-words [overflow-wrap:anywhere]">
                    {selectedRecord.title || "Untitled"}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5 break-words">{selectedRecord.category || "Logins"}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <PaidSubscriptionButton
                  returnTo="passwords"
                  name={selectedRecord.title || ""}
                  account={selectedRecord.username || ""}
                  notes={selectedRecord.website || ""}
                  compact
                />
                <button
                  type="button"
                  disabled={!isDetailLoaded}
                  onClick={() => isDetailLoaded && onEditRecord(selectedRecord.id)}
                  title={isDetailLoaded ? "Edit record" : "Wait until record finishes loading"}
                  className="h-8 px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  aria-label="Close details drawer"
                  className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs custom-scrollbar">
              {isDetailError ? (
                <div className="p-5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-center space-y-3">
                  <div className="text-sm font-black text-rose-200">Couldn&apos;t load this record</div>
                  <p className="text-xs text-rose-200/85 break-words">
                    {activeDetailState.error || "An unexpected error occurred while fetching record details."}
                  </p>
                  <button
                    type="button"
                    onClick={() => activeLoader.retry(selectedRecord.id, selectedRecord)}
                    className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Retry
                  </button>
                </div>
              ) : isDetailLoading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-12 rounded-xl bg-white/5" />
                  <div className="h-12 rounded-xl bg-white/5" />
                  <div className="h-24 rounded-xl bg-white/5" />
                </div>
              ) : (
                <>
                  {/* Website (supports comma-separated addresses; Open uses the first, with chooser when multiple) */}
                  {(() => {
                    const sites = parseWebsites(drawerDetails?.website || selectedRecord.website)
                    if (sites.length === 0) return null
                    return (
                      <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Website{sites.length > 1 ? `s (${sites.length})` : ""}
                            </div>
                            <div className="text-slate-200 truncate">{sites[0]}</div>
                          </div>
                          <a
                            href={toFullUrl(sites[0])}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-cyan-200 font-bold inline-flex items-center gap-1 shrink-0"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        {sites.length > 1 && (
                          <div className="pt-1.5 border-t border-white/5 space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Other saved addresses
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {sites.slice(1).map((site, i) => (
                                <a
                                  key={`${site}-${i}`}
                                  href={toFullUrl(site)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-cyan-200 font-semibold inline-flex items-center gap-1 max-w-full"
                                >
                                  <span className="truncate">{site}</span>
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* Username */}
                  {(drawerDetails?.username || selectedRecord.username) && (
                    <div className="p-3 rounded-xl bg-slate-950 border border-white/10 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Username</div>
                        <div className="text-white font-semibold truncate">{drawerDetails?.username || selectedRecord.username}</div>
                      </div>
                      <button
                        type="button"
                        disabled={!isDetailLoaded}
                        onClick={() => {
                          if (!isDetailLoaded) return
                          safeCopyToClipboard(drawerDetails?.username || selectedRecord.username || "").then((ok) => {
                            if (ok) toast.success("Username copied")
                            else toast.error("Unable to copy username on this browser")
                          })
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </div>
                  )}

                  {/* Password (masked; Reveal auto-hides after 15s; Copy clears clipboard after 30s) */}
                  <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-200">Password</div>
                        <div className="text-white font-mono text-sm break-all">
                          {passwordRevealed
                            ? drawerDetails?.password || drawerDetails?.item_metadata?.password || "(none)"
                            : "••••••••••••"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={!isDetailLoaded}
                          onClick={handleRevealToggle}
                          title={passwordRevealed ? "Hide password" : "Reveal password (auto-hides in 15s)"}
                          aria-label={passwordRevealed ? "Hide password" : "Reveal password"}
                          className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {passwordRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          disabled={!isDetailLoaded}
                          onClick={() =>
                            isDetailLoaded &&
                            copySecretWithClear(
                              drawerDetails?.password || drawerDetails?.item_metadata?.password || "",
                              "Password",
                              30
                            )
                          }
                          title="Copy password (clears clipboard in 30s)"
                          aria-label="Copy password"
                          className="h-8 px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-40 disabled:cursor-not-allowed border border-cyan-500/30 text-cyan-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" /> Copy
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Notes */}
                  {(drawerDetails?.notes || drawerDetails?.item_metadata?.notes) && (
                    <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Notes</div>
                      <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {drawerDetails?.notes || drawerDetails?.item_metadata?.notes}
                      </p>
                    </div>
                  )}

                  {/* Custom Fields (supports camelCase customFields from EditPasswordModal and snake_case custom_fields) */}
                  {(() => {
                    const customFieldsList =
                      drawerDetails?.item_metadata?.customFields ||
                      drawerDetails?.customFields ||
                      drawerDetails?.item_metadata?.custom_fields ||
                      drawerDetails?.custom_fields ||
                      []
                    if (!Array.isArray(customFieldsList) || customFieldsList.length === 0) return null
                    return (
                      <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Custom Fields</div>
                        {customFieldsList.map((cf: any, i: number) => {
                          const isSecret = cf?.type === "password" || cf?.type === "hidden" || cf?.type === "pin"
                          const valStr = String(cf?.value ?? "")
                          return (
                            <div key={cf?.id || i} className="flex items-start justify-between gap-2 border-t border-white/5 pt-2 first:border-0 first:pt-0">
                              <div className="min-w-0 flex-1">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  {cf?.label || cf?.name || "Field"}
                                </div>
                                <div className="text-white font-semibold whitespace-pre-wrap break-words mt-0.5">
                                  {isSecret && !passwordRevealed ? "••••••••" : (valStr || "—")}
                                </div>
                              </div>
                              {valStr && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isSecret) {
                                      copySecretWithClear(valStr, cf?.label || cf?.name || "Field", 30)
                                    } else {
                                      safeCopyToClipboard(valStr).then((ok) => {
                                        if (ok) toast.success(`${cf?.label || cf?.name || "Field"} copied`)
                                      })
                                    }
                                  }}
                                  title={`Copy ${cf?.label || cf?.name || "field"}`}
                                  className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()}

                  {/* Tags & Folder & Dates */}
                  <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Folder</span>
                      <span className="text-slate-200 font-semibold">
                        {selectedRecord.folder_id
                          ? folderMap.get(selectedRecord.folder_id)?.title || folderMap.get(selectedRecord.folder_id)?.name || "Folder"
                          : "Root (No folder)"}
                      </span>
                    </div>
                    {Array.isArray(drawerDetails?.tags || selectedRecord.tags) &&
                      (drawerDetails?.tags || selectedRecord.tags).length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap pt-1">
                          {(drawerDetails?.tags || selectedRecord.tags).map((t: string, i: number) => (
                            <span key={i} className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-slate-300">
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    <div className="flex items-center justify-between pt-1 border-t border-white/5">
                      <span className="text-slate-500">Created</span>
                      <span className="text-slate-400 font-mono">
                        {selectedRecord.created_at ? new Date(selectedRecord.created_at).toLocaleDateString() : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Updated</span>
                      <span className="text-slate-400 font-mono">
                        {selectedRecord.updatedAt || selectedRecord.created_at
                          ? new Date(selectedRecord.updatedAt || selectedRecord.created_at).toLocaleDateString()
                          : "—"}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>
          </div>
        )}
      </div>
    </DndContext>
  )
}
