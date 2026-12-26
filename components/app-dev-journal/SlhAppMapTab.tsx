"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderTree,
  GripVertical,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import {
  SLH_APP_MAP_DEFAULT_STATUSES,
  SLH_APP_MAP_PREFS_STORAGE_KEY,
  SLH_APP_MAP_SECRET_HINT,
} from "@/lib/slh-app-map-constants"
import {
  buildAppMapTree,
  buildNonDestructiveSyncRows,
  buildScanImportUpdates,
  buildSlhRegistryCatalog,
  computeRegistrySyncPreview,
  detectSecretLikeContent,
  exportAppMapAsJson,
  exportAppMapAsMarkdown,
  type AppMapSortMode,
  type ScanModulePayload,
  type SlhAppMapKind,
  type SlhAppMapLogEntry,
  type SlhAppMapRecord,
  type SlhAppMapTreeNode,
  type SyncPreviewResult,
} from "@/lib/slh-app-map"
import {
  addSlhAppMapLogEntry,
  applyBatchedRegistrySync,
  batchUpdateAppMapRows,
  deleteSlhAppMapLogEntry,
  deleteSlhAppMapRecord,
  fetchFullSlhAppMapForExport,
  fetchSlhAppMapDetail,
  fetchSlhAppMapList,
  saveSlhAppMapRecord,
} from "@/lib/slh-app-map-api"

type SortMode = AppMapSortMode

const MANUAL_ORDER_STORAGE_KEY = "slh_app_map_manual_order_v1"
const FILTERS_OPEN_STORAGE_KEY = "slh_app_map_filters_open_v1"
const ADMIN_CARD_OPEN_STORAGE_KEY = "slh_app_map_admin_card_open_v1"

interface UiPrefs {
  sortBy: SortMode
  statusFilter: string
  showRetired: boolean
  onlyIssues: boolean
  onlyTodo: boolean
}

const DEFAULT_UI_PREFS: UiPrefs = {
  sortBy: "az",
  statusFilter: "ALL",
  showRetired: false,
  onlyIssues: false,
  onlyTodo: false,
}

function statusBadgeCls(status: string, retired?: boolean): string {
  if (retired || status.toLowerCase() === "retired") {
    return "bg-slate-600/30 border-slate-400/40 text-slate-300"
  }
  const s = status.toLowerCase()
  if (s === "stable") return "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
  if (s === "in progress") return "bg-sky-500/20 border-sky-400/40 text-sky-200"
  if (s === "needs work") return "bg-amber-500/20 border-amber-400/40 text-amber-200"
  if (s === "planned") return "bg-purple-500/20 border-purple-400/40 text-purple-200"
  return "bg-white/10 border-white/20 text-slate-200"
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function linesToArray(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function arrayToLines(arr?: string[] | null): string {
  return Array.isArray(arr) ? arr.join("\n") : ""
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export interface SlhAppMapTabProps {
  existingJournalNames?: Set<string>
  onOpenJournalRecord?: (appName: string) => void
  onImportAllSlhApps?: () => void
  onUndoSlhImport?: () => void
}

export default function SlhAppMapTab({
  existingJournalNames,
  onOpenJournalRecord,
  onImportAllSlhApps,
  onUndoSlhImport,
}: SlhAppMapTabProps = {}) {
  const { user, isLocked } = useAuth()
  const router = useRouter()
  const userId = user?.id || null

  const [records, setRecords] = useState<SlhAppMapRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [missingTable, setMissingTable] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // UI controls (prefs remembered per device via useEffect; record data NEVER in localStorage)
  const [search, setSearch] = useState("")
  const [prefs, setPrefs] = useState<UiPrefs>(DEFAULT_UI_PREFS)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkStatus, setBulkStatus] = useState("Stable")
  const [bulkBusy, setBulkBusy] = useState(false)

  // Drag-and-drop re-parenting
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)

  // Sync from registry preview modal
  const [syncPreview, setSyncPreview] = useState<SyncPreviewResult | null>(null)
  const [syncChecked, setSyncChecked] = useState<Set<string>>(new Set())
  const [syncApplying, setSyncApplying] = useState(false)

  // Import scan
  const scanFileInputRef = useRef<HTMLInputElement | null>(null)

  // Record drawer
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerLoading, setDrawerLoading] = useState(false)
  const [drawerSaving, setDrawerSaving] = useState(false)
  const [draft, setDraft] = useState<Partial<SlhAppMapRecord> | null>(null)
  const [featuresText, setFeaturesText] = useState("")
  const [filesText, setFilesText] = useState("")
  const [tablesText, setTablesText] = useState("")
  const [settingsHelpText, setSettingsHelpText] = useState("")
  const [drawerLogs, setDrawerLogs] = useState<SlhAppMapLogEntry[]>([])
  const [newLogDate, setNewLogDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [newLogText, setNewLogText] = useState("")
  const [newLogCommit, setNewLogCommit] = useState("")
  const [addingLog, setAddingLog] = useState(false)

  const [manualOrderIds, setManualOrderIds] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false)
  const [adminCardOpen, setAdminCardOpen] = useState<boolean>(false)

  // Hydrate UI prefs & manual order in useEffect (hydration-safe, never stores record data)
  useEffect(() => {
    const isPhone = typeof window !== "undefined" && window.innerWidth < 768
    try {
      const raw = window.localStorage.getItem(SLH_APP_MAP_PREFS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        const mappedSort: SortMode =
          parsed.sortBy === "custom"
            ? "manual"
            : parsed.sortBy === "updated"
              ? "newest"
              : ["manual", "az", "za", "newest", "oldest", "status"].includes(parsed.sortBy)
                ? parsed.sortBy
                : "az"
        setPrefs({
          sortBy: mappedSort,
          statusFilter: typeof parsed.statusFilter === "string" ? parsed.statusFilter : "ALL",
          showRetired: Boolean(parsed.showRetired),
          onlyIssues: Boolean(parsed.onlyIssues),
          onlyTodo: Boolean(parsed.onlyTodo),
        })
      }
      const rawOrder = window.localStorage.getItem(MANUAL_ORDER_STORAGE_KEY)
      if (rawOrder) {
        const parsedOrder = JSON.parse(rawOrder)
        if (Array.isArray(parsedOrder)) {
          setManualOrderIds(parsedOrder.map((x) => String(x || "")).filter(Boolean))
        }
      }
      const rawFilters = window.localStorage.getItem(FILTERS_OPEN_STORAGE_KEY)
      setFiltersOpen(rawFilters === null ? !isPhone : rawFilters === "1")
      const rawAdmin = window.localStorage.getItem(ADMIN_CARD_OPEN_STORAGE_KEY)
      setAdminCardOpen(rawAdmin === null ? !isPhone : rawAdmin === "1")
    } catch {
      // ignore storage errors
    }
  }, [])

  const saveManualOrder = useCallback((nextOrder: string[]) => {
    const deduped = Array.from(new Set(nextOrder.filter(Boolean)))
    setManualOrderIds(deduped)
    try {
      if (deduped.length === 0) window.localStorage.removeItem(MANUAL_ORDER_STORAGE_KEY)
      else window.localStorage.setItem(MANUAL_ORDER_STORAGE_KEY, JSON.stringify(deduped))
    } catch {
      // ignore
    }
  }, [])

  const toggleFiltersOpen = () => {
    setFiltersOpen((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(FILTERS_OPEN_STORAGE_KEY, next ? "1" : "0")
      } catch {
        // ignore
      }
      return next
    })
  }

  const toggleAdminCardOpen = () => {
    setAdminCardOpen((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(ADMIN_CARD_OPEN_STORAGE_KEY, next ? "1" : "0")
      } catch {
        // ignore
      }
      return next
    })
  }

  const manualOrderSet = useMemo(() => new Set(manualOrderIds), [manualOrderIds])

  const activeFilterCount = useMemo(() => {
    let c = 0
    if (prefs.statusFilter !== "ALL") c++
    if (prefs.showRetired) c++
    if (prefs.onlyIssues) c++
    if (prefs.onlyTodo) c++
    return c
  }, [prefs])

  const updatePrefs = (patch: Partial<UiPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch }
      try {
        window.localStorage.setItem(SLH_APP_MAP_PREFS_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const loadList = useCallback(
    async (force = false) => {
      if (!userId || isLocked) {
        setLoading(false)
        return
      }
      setLoading(true)
      setErrorMsg(null)
      const res = await fetchSlhAppMapList(userId, force)
      setRecords(res.records)
      setMissingTable(Boolean(res.missingTable))
      if (!res.ok) setErrorMsg(res.error || "Could not load SLH App Map")
      setLoading(false)
    },
    [userId, isLocked]
  )

  useEffect(() => {
    void loadList(false)
  }, [loadList])

  const allStatuses = useMemo(() => {
    const s = new Set<string>(SLH_APP_MAP_DEFAULT_STATUSES)
    for (const r of records) {
      if (r.status) s.add(r.status)
    }
    return Array.from(s)
  }, [records])

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase()
    const matchesRecord = (r: SlhAppMapRecord): boolean => {
      if (!prefs.showRetired && r.retired) return false
      if (prefs.statusFilter !== "ALL" && r.status !== prefs.statusFilter) return false
      if (prefs.onlyIssues && !String(r.known_issues || "").trim()) return false
      if (prefs.onlyTodo && !String(r.todo || "").trim()) return false
      if (!q) return true
      return (
        r.name.toLowerCase().includes(q) ||
        String(r.route || "").toLowerCase().includes(q) ||
        String(r.status || "").toLowerCase().includes(q) ||
        String(r.known_issues || "").toLowerCase().includes(q) ||
        String(r.todo || "").toLowerCase().includes(q) ||
        String(r.registry_id || "").toLowerCase().includes(q)
      )
    }

    const fullTree = buildAppMapTree(records, prefs.sortBy, manualOrderIds)
    const filterNodes = (nodes: SlhAppMapTreeNode[]): SlhAppMapTreeNode[] => {
      const out: SlhAppMapTreeNode[] = []
      for (const node of nodes) {
        const filteredChildren = filterNodes(node.children)
        if (matchesRecord(node.record) || filteredChildren.length > 0) {
          out.push({ record: node.record, children: filteredChildren })
        }
      }
      return out
    }
    return filterNodes(fullTree)
  }, [records, search, prefs, manualOrderIds])

  const handleReorderInSingleList = useCallback(
    (dragId: string, targetId: string) => {
      if (!dragId || !targetId || dragId === targetId) return
      const currentTopIds = filteredTree.map((n) => n.record.id)
      const fromIdx = currentTopIds.indexOf(dragId)
      const toIdx = currentTopIds.indexOf(targetId)
      if (fromIdx === -1 || toIdx === -1) return
      const reordered = [...currentTopIds]
      const [moved] = reordered.splice(fromIdx, 1)
      reordered.splice(toIdx, 0, moved)

      // Keep the moved item + all already-manual items at their new relative positions
      const nextManual = new Set(manualOrderIds)
      nextManual.add(dragId)
      const finalManualIds = reordered.filter((id) => nextManual.has(id))
      saveManualOrder(finalManualIds)
      if (prefs.sortBy !== "manual") {
        updatePrefs({ sortBy: "manual" })
      }
      toast.success("Moved app in manual order")
    },
    [filteredTree, manualOrderIds, prefs.sortBy, saveManualOrder]
  )

  const handleClearManualPosition = useCallback(
    (id: string) => {
      saveManualOrder(manualOrderIds.filter((x) => x !== id))
      toast.success("Cleared manual position")
    },
    [manualOrderIds, saveManualOrder]
  )

  const handleResetManualOrder = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Forget all manual moves and return to the default order?")
    ) {
      return
    }
    saveManualOrder([])
    if (prefs.sortBy === "manual" || prefs.sortBy === "custom") {
      updatePrefs({ sortBy: "az" })
    }
    toast.success("Manual order reset")
  }, [prefs.sortBy, saveManualOrder])

  const handleCleanupSavedMoves = useCallback(() => {
    saveManualOrder([])
    if (prefs.sortBy === "manual" || prefs.sortBy === "custom") {
      updatePrefs({ sortBy: "az" })
    }
    toast.success("Cleaned up saved manual moves")
  }, [prefs.sortBy, saveManualOrder])

  const expandAll = () => {
    const next: Record<string, boolean> = {}
    for (const n of filteredTree) {
      if (n.children.length > 0) next[n.record.id] = true
    }
    setExpandedIds(next)
  }

  const collapseAll = () => {
    setExpandedIds({})
  }

  const openSyncPreview = () => {
    const catalog = buildSlhRegistryCatalog()
    const preview = computeRegistrySyncPreview(records, catalog)
    const allIds = new Set<string>([
      ...preview.toCreate.map((x) => x.registry_id),
      ...preview.toRename.map((x) => x.registry_id),
      ...preview.toRetire.map((x) => x.registry_id),
    ])
    setSyncChecked(allIds)
    setSyncPreview(preview)
  }

  const handleApplySync = async () => {
    if (!userId || !syncPreview) return
    setSyncApplying(true)
    const { creates, updates } = buildNonDestructiveSyncRows(records, syncPreview, syncChecked, userId)
    const res = await applyBatchedRegistrySync(userId, creates, updates, records)
    setSyncApplying(false)
    if (!res.ok) {
      toast.error(res.error || "Sync failed")
      return
    }
    setSyncPreview(null)
    toast.success(`Synced ${creates.length} new, ${updates.length} updated`)
    await loadList(true)
  }

  const handleScanFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !userId) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as ScanModulePayload
      if (!parsed || typeof parsed.modules !== "object") {
        toast.error("Invalid scan JSON file (missing modules object)")
        return
      }
      // Fetch full records so we never overwrite non-empty files/tables
      const fullRes = await fetchFullSlhAppMapForExport(userId)
      if (!fullRes.ok) {
        toast.error(fullRes.error || "Could not load records for scan import")
        return
      }
      const updates = buildScanImportUpdates(fullRes.records, parsed)
      if (updates.length === 0) {
        toast.info("No empty files/tables fields to fill from this scan")
        return
      }
      const byId = new Map(fullRes.records.map((r) => [r.id, r]))
      const rows = updates.map((u) => ({
        id: u.id,
        name: byId.get(u.id)?.name || "Untitled",
        ...(u.files ? { files: u.files } : {}),
        ...(u.tables ? { tables: u.tables } : {}),
      }))
      const saveRes = await batchUpdateAppMapRows(userId, rows)
      if (!saveRes.ok) {
        toast.error(saveRes.error || "Failed to import scan")
        return
      }
      toast.success(`Imported scan into ${rows.length} module${rows.length === 1 ? "" : "s"}`)
      await loadList(true)
    } catch {
      toast.error("Could not parse scan JSON file")
    }
  }

  const handleOpenRecord = async (rec: SlhAppMapRecord) => {
    if (!userId) return
    setDrawerOpen(true)
    setDraft({ ...rec })
    setFeaturesText(arrayToLines(rec.features))
    setFilesText(arrayToLines(rec.files))
    setTablesText(arrayToLines(rec.tables))
    setSettingsHelpText(arrayToLines(rec.settings_help))
    setDrawerLogs([])
    setDrawerLoading(true)
    const res = await fetchSlhAppMapDetail(userId, rec.id)
    setDrawerLoading(false)
    if (res.ok && res.detail) {
      const merged = { ...rec, ...res.detail }
      setDraft(merged)
      setFeaturesText(arrayToLines(merged.features))
      setFilesText(arrayToLines(merged.files))
      setTablesText(arrayToLines(merged.tables))
      setSettingsHelpText(arrayToLines(merged.settings_help))
      setDrawerLogs(res.logs)
    }
  }

  const handleOpenAddCustom = () => {
    setDrawerOpen(true)
    setDrawerLoading(false)
    setDraft({
      registry_id: null,
      parent_id: null,
      kind: "app",
      name: "",
      route: "",
      icon: "",
      help_section: "",
      status: "Planned",
      summary: "",
      known_issues: "",
      todo: "",
      notes: "",
      version: "",
      last_commit: "",
      retired: false,
      sort_order: (records.length + 1) * 10,
    })
    setFeaturesText("")
    setFilesText("")
    setTablesText("")
    setSettingsHelpText("")
    setDrawerLogs([])
  }

  const secretCheck = useMemo(() => {
    if (!draft) return { hasWarning: false, reasons: [] as string[] }
    const combined = [
      draft.name || "",
      draft.summary || "",
      draft.known_issues || "",
      draft.todo || "",
      draft.notes || "",
      featuresText,
      settingsHelpText,
      newLogText,
    ].join("\n")
    return detectSecretLikeContent(combined)
  }, [draft, featuresText, settingsHelpText, newLogText])

  const handleSaveDrawer = async () => {
    if (!userId || !draft) return
    if (!String(draft.name || "").trim()) {
      toast.error("Name is required")
      return
    }
    setDrawerSaving(true)
    const payload: Partial<SlhAppMapRecord> & { id?: string } = {
      ...(draft.id ? { id: draft.id } : {}),
      registry_id: draft.registry_id ?? null,
      parent_id: draft.parent_id || null,
      kind: (draft.kind || "app") as SlhAppMapKind,
      name: String(draft.name).trim(),
      route: String(draft.route || "").trim(),
      icon: String(draft.icon || "").trim(),
      help_section: String(draft.help_section || "").trim(),
      status: String(draft.status || "Stable").trim(),
      summary: String(draft.summary || ""),
      features: linesToArray(featuresText),
      files: linesToArray(filesText),
      tables: linesToArray(tablesText),
      settings_help: linesToArray(settingsHelpText),
      known_issues: String(draft.known_issues || ""),
      todo: String(draft.todo || ""),
      notes: String(draft.notes || ""),
      version: String(draft.version || "").trim(),
      last_commit: String(draft.last_commit || "").trim() || null,
      retired: Boolean(draft.retired),
      sort_order: Number(draft.sort_order) || 0,
    }
    const res = await saveSlhAppMapRecord(userId, payload)
    setDrawerSaving(false)
    if (!res.ok || !res.record) {
      toast.error(res.error || "Could not save record")
      return
    }
    setDraft(res.record)
    toast.success("Saved")
    await loadList(true)
  }

  const handleDeleteDrawerRecord = async () => {
    if (!userId || !draft?.id) return
    if (!confirm(`Delete "${draft.name}" from SLH App Map? This cannot be undone.`)) return
    const res = await deleteSlhAppMapRecord(userId, draft.id)
    if (!res.ok) {
      toast.error(res.error || "Could not delete record")
      return
    }
    setDrawerOpen(false)
    setDraft(null)
    toast.success("Deleted")
    await loadList(true)
  }

  const handleAddLog = async () => {
    if (!userId || !draft?.id || !newLogText.trim()) return
    setAddingLog(true)
    const res = await addSlhAppMapLogEntry(userId, {
      record_id: draft.id,
      entry_date: newLogDate || new Date().toISOString().slice(0, 10),
      text: newLogText.trim(),
      commit: newLogCommit.trim() || null,
    })
    setAddingLog(false)
    if (!res.ok || !res.entry) {
      toast.error(res.error || "Could not add changelog entry")
      return
    }
    setDrawerLogs((prev) => [res.entry!, ...prev])
    setNewLogText("")
    setNewLogCommit("")
  }

  const handleDeleteLog = async (logId: string) => {
    if (!userId || !draft?.id) return
    const res = await deleteSlhAppMapLogEntry(userId, draft.id, logId)
    if (!res.ok) {
      toast.error(res.error || "Could not delete changelog entry")
      return
    }
    setDrawerLogs((prev) => prev.filter((l) => l.id !== logId))
  }

  const handleDropReparent = async (targetParentId: string | null) => {
    if (!userId || !draggedId || draggedId === targetParentId) {
      setDraggedId(null)
      setDropTargetId(null)
      return
    }
    const dragged = records.find((r) => r.id === draggedId)
    if (!dragged) return
    setDraggedId(null)
    setDropTargetId(null)
    const res = await batchUpdateAppMapRows(userId, [
      {
        id: dragged.id,
        name: dragged.name,
        parent_id: targetParentId,
        kind: targetParentId ? "sub-app" : dragged.kind === "sub-app" ? "app" : dragged.kind,
      },
    ])
    if (!res.ok) {
      toast.error(res.error || "Could not re-parent item")
      return
    }
    toast.success(targetParentId ? "Moved under parent" : "Moved to top level")
    await loadList(true)
  }

  const handleBulkSetStatus = async () => {
    if (!userId || selectedIds.length === 0 || !bulkStatus) return
    setBulkBusy(true)
    const byId = new Map(records.map((r) => [r.id, r]))
    const rows = selectedIds
      .map((id) => byId.get(id))
      .filter((r): r is SlhAppMapRecord => Boolean(r))
      .map((r) => ({
        id: r.id,
        name: r.name,
        status: bulkStatus,
        retired: bulkStatus.toLowerCase() === "retired" ? true : r.retired,
      }))
    const res = await batchUpdateAppMapRows(userId, rows)
    setBulkBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Bulk status update failed")
      return
    }
    setSelectedIds([])
    toast.success(`Updated status on ${rows.length} item${rows.length === 1 ? "" : "s"}`)
    await loadList(true)
  }

  const handleExport = async (format: "json" | "md") => {
    if (!userId) return
    const full = await fetchFullSlhAppMapForExport(userId)
    if (!full.ok) {
      toast.error(full.error || "Export failed")
      return
    }
    const dateTag = new Date().toISOString().slice(0, 10)
    if (format === "json") {
      triggerDownload(
        `slh-app-map-${dateTag}.json`,
        exportAppMapAsJson(full.records, full.logsByRecordId),
        "application/json"
      )
    } else {
      triggerDownload(
        `slh-app-map-${dateTag}.md`,
        exportAppMapAsMarkdown(full.records, full.logsByRecordId),
        "text/markdown"
      )
    }
    toast.success(`Downloaded SLH App Map (${format.toUpperCase()})`)
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  if (isLocked) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-center gap-3 text-slate-300">
        <Lock className="h-8 w-8 text-amber-400" />
        <div className="text-sm font-bold text-white">App Dev Journal is locked</div>
        <p className="text-xs text-slate-400">Unlock with your PIN to view SLH App Map.</p>
      </div>
    )
  }

  const parentCandidates = records.filter((r) => !r.parent_id && r.id !== draft?.id)

  const renderNodeRow = (node: SlhAppMapTreeNode, depth: number) => {
    const r = node.record
    const hasChildren = node.children.length > 0
    const isExpanded = Boolean(expandedIds[r.id])
    const isSelected = selectedIds.includes(r.id)
    const isDropOver = dropTargetId === r.id

    return (
      <div key={r.id} className="space-y-1">
        <div
          draggable
          onDragStart={() => setDraggedId(r.id)}
          onDragEnd={() => {
            setDraggedId(null)
            setDropTargetId(null)
          }}
          onDragOver={(e) => {
            if (draggedId && draggedId !== r.id && depth === 0) {
              e.preventDefault()
              setDropTargetId(r.id)
            }
          }}
          onDragLeave={() => {
            if (dropTargetId === r.id) setDropTargetId(null)
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (depth === 0 && draggedId) {
              handleReorderInSingleList(draggedId, r.id)
              setDraggedId(null)
              setDropTargetId(null)
            }
          }}
          className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors ${
            isDropOver
              ? "bg-sky-500/20 border-sky-400"
              : depth > 0
                ? "ml-6 bg-white/[0.025] hover:bg-white/[0.06] border-white/10"
                : "bg-[#171a26] hover:bg-[#1d2130] border-white/15"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => toggleSelect(r.id)}
              aria-label={`Select ${r.name}`}
              className="h-3.5 w-3.5 rounded border-slate-500 cursor-pointer shrink-0"
            />
            <span className="text-slate-500 cursor-grab shrink-0" title="Drag to reorder in list">
              <GripVertical className="h-3.5 w-3.5" />
            </span>
            {hasChildren ? (
              <button
                type="button"
                onClick={() => setExpandedIds((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                aria-label={isExpanded ? `Collapse ${r.name}` : `Expand ${r.name}`}
                className="p-0.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer shrink-0"
              >
                {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => void handleOpenRecord(r)}
              className="text-left min-w-0 flex-1 flex items-center gap-2 flex-wrap cursor-pointer"
            >
              <span className="text-sm font-bold text-white break-words">{r.name}</span>
              {hasChildren && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation()
                    setExpandedIds((prev) => ({ ...prev, [r.id]: !prev[r.id] }))
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      e.stopPropagation()
                      setExpandedIds((prev) => ({ ...prev, [r.id]: !prev[r.id] }))
                    }
                  }}
                  title={isExpanded ? "Hide sub-menu items" : "Show sub-menu items"}
                  className="px-2 py-0.5 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-[10px] font-bold text-violet-200 cursor-pointer"
                >
                  {node.children.length} sub {isExpanded ? "▾" : "▸"}
                </span>
              )}
              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusBadgeCls(r.status, r.retired)}`}>
                {r.status}
              </span>
              {depth === 0 && manualOrderSet.has(r.id) && (
                <HealthTooltip content="Manually positioned — click X to clear manual position">
                  <span
                    data-slh-manual-tag="true"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-fuchsia-500/20 border border-fuchsia-400/40 text-[10px] font-bold text-fuchsia-200"
                  >
                    <span>Manual</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleClearManualPosition(r.id)
                      }}
                      aria-label={`Clear manual position for ${r.name}`}
                      title="Clear manual position"
                      className="hover:text-white cursor-pointer"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                </HealthTooltip>
              )}
              {r.retired && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-200">
                  Retired
                </span>
              )}
              {Boolean(r.known_issues?.trim()) && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-300">
                  Issues
                </span>
              )}
              {Boolean(r.todo?.trim()) && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-[10px] font-semibold text-sky-300">
                  To-Do
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-slate-400">
            {onOpenJournalRecord && (() => {
              const hasRecord = existingJournalNames?.has(r.name.trim().toLowerCase())
              return (
                <HealthTooltip
                  content={
                    hasRecord
                      ? "Show this app's Dev Journal record above"
                      : "Create & open a Dev Journal record above (prefills Name only)"
                  }
                >
                  <button
                    type="button"
                    data-slh-map-record-btn="true"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenJournalRecord(r.name)
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                      hasRecord
                        ? "bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/45 text-emerald-200"
                        : "bg-indigo-500/20 hover:bg-indigo-500/35 border-indigo-400/45 text-indigo-200"
                    }`}
                  >
                    <FileText className="h-3 w-3 shrink-0" />
                    <span>{hasRecord ? "Record" : "+ Record"}</span>
                  </button>
                </HealthTooltip>
              )
            })()}
            {r.updated_at && <span className="hidden sm:inline">{formatShortDate(r.updated_at)}</span>}
            {r.route && (
              <HealthTooltip content={`Open ${r.route}`}>
                <button
                  type="button"
                  onClick={() => router.push(r.route, { scroll: false })}
                  aria-label={`Open ${r.name}`}
                  className="p-1 rounded-lg bg-white/5 hover:bg-white/15 text-sky-300 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </HealthTooltip>
            )}
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="space-y-1">
            {node.children.map((child) => renderNodeRow(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="p-2 sm:p-4 max-w-6xl mx-auto space-y-3 text-white">
      {/* Search box (always visible outside Filters & Sort panel) */}
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search apps, sub-apps, routes, issues, to-do..."
          aria-label="Search SLH App Map"
          className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#181c2a] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
      </div>

      {/* Collapsible Filters & Sort panel (scrolls away with page, NOT sticky) */}
      <div
        data-slh-filters-panel="true"
        className="rounded-xl bg-[#171b29] border border-white/12 overflow-hidden"
      >
        <button
          type="button"
          onClick={toggleFiltersOpen}
          aria-expanded={filtersOpen}
          aria-label="Toggle Filters and Sort"
          className="w-full h-9 px-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-100 hover:bg-white/5 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            <span>Filters &amp; Sort</span>
            {activeFilterCount > 0 && (
              <span
                data-slh-active-filter-count="true"
                className="px-1.5 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/45 text-[10px] font-bold text-violet-200 leading-none"
              >
                {activeFilterCount}
              </span>
            )}
          </span>
          {filtersOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          )}
        </button>

        {filtersOpen && (
          <div className="p-2.5 pt-2 border-t border-white/10 space-y-2">
            {/* Sort menu FIRST at the top */}
            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="slh-app-map-sort" className="text-[11px] font-semibold text-slate-400 shrink-0">
                Sort:
              </label>
              <select
                id="slh-app-map-sort"
                aria-label="Sort SLH App Map"
                value={prefs.sortBy === "custom" ? "manual" : prefs.sortBy === "updated" ? "newest" : prefs.sortBy}
                onChange={(e) => updatePrefs({ sortBy: e.target.value as SortMode })}
                className="flex-1 min-w-[140px] h-9 px-2.5 rounded-lg bg-[#121622] border border-white/15 text-xs text-white"
              >
                <option value="manual">Manually set</option>
                <option value="az">A–Z</option>
                <option value="za">Z–A</option>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="status">Status</option>
              </select>

              <select
                aria-label="Filter by status"
                value={prefs.statusFilter}
                onChange={(e) => updatePrefs({ statusFilter: e.target.value })}
                className="flex-1 min-w-[130px] h-9 px-2.5 rounded-lg bg-[#121622] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All statuses</option>
                {allStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <label className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.showRetired}
                  onChange={(e) => updatePrefs({ showRetired: e.target.checked })}
                />
                <span>Retired</span>
              </label>
              <label className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.onlyIssues}
                  onChange={(e) => updatePrefs({ onlyIssues: e.target.checked })}
                />
                <span>Has issues</span>
              </label>
              <label className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.onlyTodo}
                  onChange={(e) => updatePrefs({ onlyTodo: e.target.checked })}
                />
                <span>Has to-do</span>
              </label>

              <button
                type="button"
                onClick={expandAll}
                className="h-9 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 cursor-pointer"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="h-9 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 cursor-pointer"
              >
                Collapse all
              </button>

              {manualOrderIds.length > 0 && (
                <HealthTooltip content="Forget all manual moves and return to the default order">
                  <button
                    type="button"
                    onClick={handleResetManualOrder}
                    className="h-9 px-2.5 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/35 text-xs font-semibold text-fuchsia-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset manual order</span>
                  </button>
                </HealthTooltip>
              )}

              <HealthTooltip content="Clear any leftover saved manual moves">
                <button
                  type="button"
                  onClick={handleCleanupSavedMoves}
                  className="h-9 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 cursor-pointer"
                >
                  Clean up saved moves
                </button>
              </HealthTooltip>
            </div>
          </div>
        )}
      </div>

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-violet-950/50 border border-violet-400/40 text-xs">
          <span className="font-bold text-violet-100">{selectedIds.length} selected</span>
          <div className="flex items-center gap-2">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="px-2 py-1 rounded-lg bg-[#181c2a] border border-white/15 text-xs text-white"
            >
              {allStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkSetStatus()}
              className="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              {bulkBusy ? "Updating..." : "Set status"}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 rounded-lg bg-white/10 text-slate-200 cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-300">
          <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
          <span className="text-xs">Loading SLH App Map...</span>
        </div>
      ) : missingTable ? (
        <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-100 space-y-2 text-xs">
          <div className="font-bold text-sm">SLH App Map tables not set up yet</div>
          <p>
            Run <code className="px-1 py-0.5 rounded bg-black/40">supabase/migrations/20261217_slh_app_map.sql</code> in the Supabase SQL Editor, insert your user into <code className="px-1 py-0.5 rounded bg-black/40">app_admins</code>, then tap Retry.
          </p>
          <button
            type="button"
            onClick={() => void loadList(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 font-semibold cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : errorMsg ? (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs space-y-2">
          <div className="font-bold">{errorMsg}</div>
          <button
            type="button"
            onClick={() => void loadList(true)}
            className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : filteredTree.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-3">
          <p className="text-sm text-slate-300">
            {records.length === 0
              ? 'No SLH App Map entries yet. Click "Sync from registry" to populate all apps and sub-apps.'
              : "No entries match your current search or filters."}
          </p>
          {records.length === 0 && (
            <button
              type="button"
              onClick={openSyncPreview}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync from registry</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {filteredTree.map((node) => renderNodeRow(node, 0))}
        </div>
      )}

      {/* Collapsible SLH App Map Admin Card — ALWAYS pinned at the BOTTOM after the app list */}
      <div
        data-slh-app-map-card="bottom"
        className="rounded-2xl bg-[#171b29] border border-white/15 overflow-hidden"
      >
        <button
          type="button"
          onClick={toggleAdminCardOpen}
          aria-expanded={adminCardOpen}
          aria-label="Toggle SLH App Map admin tools"
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/5 cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-violet-600 to-sky-600 flex items-center justify-center shrink-0">
              <FolderTree className="h-3.5 w-3.5 text-white" />
            </div>
            <span className="text-sm font-black text-white truncate">SLH App Map</span>
            <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200 shrink-0">
              {filteredTree.length} apps
            </span>
            <span
              data-slh-admin-status="on"
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold shrink-0"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>Admin access: on</span>
            </span>
          </div>
          {adminCardOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          )}
        </button>

        {adminCardOpen && (
          <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
            <p className="text-xs text-slate-400">
              Isolated architecture inventory for SecureLifeHub apps, sub-pages, files, tables, and changelogs.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <HealthTooltip content="Preview and sync apps and sub-apps from the SLH registry (never overwrites edited fields)">
                <button
                  type="button"
                  onClick={openSyncPreview}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync from registry</span>
                </button>
              </HealthTooltip>

              {onImportAllSlhApps && (
                <HealthTooltip content="Add all 24 main SLH apps (12 Core + 12 Quick Tools) and their sub-apps into Dev Journal">
                  <button
                    type="button"
                    onClick={onImportAllSlhApps}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/45 text-emerald-100 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add all SLH apps to Dev Journal</span>
                  </button>
                </HealthTooltip>
              )}

              {onUndoSlhImport && (
                <HealthTooltip content="Restore the backup saved before the last SLH apps import">
                  <button
                    type="button"
                    onClick={onUndoSlhImport}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-400/40 text-amber-100 text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Undo last import</span>
                  </button>
                </HealthTooltip>
              )}

              <HealthTooltip content="Import .slh-app-map-scan.json generated by npm run slh-map:scan (fills empty files/tables only)">
                <button
                  type="button"
                  onClick={() => scanFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import scan</span>
                </button>
              </HealthTooltip>
              <input
                ref={scanFileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => void handleScanFileChosen(e)}
              />

              <button
                type="button"
                onClick={handleOpenAddCustom}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/40 text-sky-100 text-xs font-bold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add custom</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExport("json")}
                title="Download SLH App Map as JSON (local download only)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExport("md")}
                title="Download SLH App Map as Markdown (local download only)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>MD</span>
              </button>
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{SLH_APP_MAP_SECRET_HINT}</span>
            </div>
          </div>
        )}
      </div>

      {/* Sync from Registry Preview Modal (portaled to document.body above headers/bottom nav) */}
      {syncPreview && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSyncPreview(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sync from Registry Preview"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-[#161926] border border-white/15 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">Sync from Registry — Preview</h3>
                <p className="text-xs text-slate-400">
                  {syncPreview.toCreate.length} new • {syncPreview.toRename.length} renamed • {syncPreview.toRetire.length} retired • {syncPreview.unchangedCount} unchanged. Only empty fields are filled; edited fields are never overwritten.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncPreview(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {syncPreview.toCreate.length === 0 &&
              syncPreview.toRename.length === 0 &&
              syncPreview.toRetire.length === 0 ? (
                <div className="py-8 text-center text-emerald-300 font-semibold">
                  Everything is already up to date with the registry!
                </div>
              ) : (
                <>
                  {[
                    { title: "New items", items: syncPreview.toCreate, badge: "bg-emerald-500/20 text-emerald-200" },
                    { title: "Renamed / Restored", items: syncPreview.toRename, badge: "bg-sky-500/20 text-sky-200" },
                    { title: "Retired (missing from registry — never deleted)", items: syncPreview.toRetire, badge: "bg-rose-500/20 text-rose-200" },
                  ]
                    .filter((g) => g.items.length > 0)
                    .map((group) => (
                      <div key={group.title} className="space-y-1.5">
                        <div className="font-bold uppercase tracking-wider text-[11px] text-slate-400">
                          {group.title} ({group.items.length})
                        </div>
                        {group.items.map((item) => (
                          <label
                            key={item.registry_id}
                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/10 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={syncChecked.has(item.registry_id)}
                              onChange={(e) => {
                                setSyncChecked((prev) => {
                                  const next = new Set(prev)
                                  if (e.target.checked) next.add(item.registry_id)
                                  else next.delete(item.registry_id)
                                  return next
                                })
                              }}
                            />
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${group.badge}`}>
                              {item.change}
                            </span>
                            <span className="font-semibold text-white flex-1 min-w-0 break-words">
                              {item.previousName ? `${item.previousName} → ${item.name}` : item.name}
                            </span>
                            <code className="text-[10px] text-slate-400">{item.registry_id}</code>
                          </label>
                        ))}
                      </div>
                    ))}
                </>
              )}
            </div>

            <div className="px-5 py-3 border-t border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncPreview(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={syncApplying || syncChecked.size === 0}
                onClick={() => void handleApplySync()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
              >
                {syncApplying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                <span>Apply ({syncChecked.size})</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Record Edit Drawer (portaled to document.body above headers/bottom nav) */}
      {drawerOpen && draft && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit SLH App Map Record"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-[100dvh] bg-[#141724] border-l border-white/15 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-black text-white truncate">
                  {draft.id ? draft.name || "Edit Record" : "New Custom Record"}
                </h3>
                <p className="text-[11px] text-slate-400">{SLH_APP_MAP_SECRET_HINT}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {draft.route && (
                  <button
                    type="button"
                    onClick={() => router.push(draft.route!, { scroll: false })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/40 text-sky-100 text-xs font-bold cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open app</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close drawer"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {secretCheck.hasWarning && (
              <div
                data-secret-warning="true"
                className="mx-5 mt-3 p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-xs flex items-start gap-2"
              >
                <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Possible secret detected ({secretCheck.reasons.join(", ")})</div>
                  <div>{SLH_APP_MAP_SECRET_HINT}</div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              {drawerLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
                  <span>Loading details...</span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Name</label>
                      <input
                        type="text"
                        value={draft.name || ""}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Status</label>
                      <SmartSelect
                        fieldKey="slh_app_map_status"
                        value={draft.status || "Stable"}
                        onChange={(val) => setDraft({ ...draft, status: val })}
                        previousValues={allStatuses}
                        placeholder="Select status..."
                        compact
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Kind</label>
                      <select
                        value={draft.kind || "app"}
                        onChange={(e) => setDraft({ ...draft, kind: e.target.value as SlhAppMapKind })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                      >
                        <option value="app">app</option>
                        <option value="sub-app">sub-app</option>
                        <option value="dashboard-card">dashboard-card</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Parent app</label>
                      <select
                        value={draft.parent_id || ""}
                        onChange={(e) => setDraft({ ...draft, parent_id: e.target.value || null })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                      >
                        <option value="">(Top-level)</option>
                        {parentCandidates.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Route</label>
                      <input
                        type="text"
                        value={draft.route || ""}
                        onChange={(e) => setDraft({ ...draft, route: e.target.value })}
                        placeholder="/?page=..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Version / Last commit</label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={draft.version || ""}
                          onChange={(e) => setDraft({ ...draft, version: e.target.value })}
                          placeholder="v1.0"
                          className="w-1/2 px-2 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                        />
                        <input
                          type="text"
                          value={draft.last_commit || ""}
                          onChange={(e) => setDraft({ ...draft, last_commit: e.target.value })}
                          placeholder="commit hash"
                          className="w-1/2 px-2 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.retired)}
                      onChange={(e) => setDraft({ ...draft, retired: e.target.checked })}
                    />
                    <span>Retired</span>
                  </label>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Summary</label>
                    <textarea
                      rows={2}
                      value={draft.summary || ""}
                      onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Features (one per line)</label>
                      <textarea
                        rows={3}
                        value={featuresText}
                        onChange={(e) => setFeaturesText(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Settings / Help refs (one per line)</label>
                      <textarea
                        rows={3}
                        value={settingsHelpText}
                        onChange={(e) => setSettingsHelpText(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1 flex items-center gap-1">
                        <FileCode2 className="h-3 w-3" /> Files (one per line)
                      </label>
                      <textarea
                        rows={3}
                        value={filesText}
                        onChange={(e) => setFilesText(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Database tables (one per line)</label>
                      <textarea
                        rows={3}
                        value={tablesText}
                        onChange={(e) => setTablesText(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white font-mono text-[11px]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Known issues</label>
                    <textarea
                      rows={2}
                      value={draft.known_issues || ""}
                      onChange={(e) => setDraft({ ...draft, known_issues: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">To-Do</label>
                    <textarea
                      rows={2}
                      value={draft.todo || ""}
                      onChange={(e) => setDraft({ ...draft, todo: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Notes</label>
                    <textarea
                      rows={2}
                      value={draft.notes || ""}
                      onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                    />
                  </div>

                  {/* Changelog */}
                  {draft.id && (
                    <div className="pt-3 border-t border-white/10 space-y-2">
                      <div className="font-bold text-slate-200">Changelog ({drawerLogs.length})</div>
                      <div className="flex flex-wrap gap-1.5">
                        <input
                          type="date"
                          value={newLogDate}
                          onChange={(e) => setNewLogDate(e.target.value)}
                          className="px-2 py-1 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                        />
                        <input
                          type="text"
                          value={newLogText}
                          onChange={(e) => setNewLogText(e.target.value)}
                          placeholder="What changed..."
                          className="flex-1 min-w-[140px] px-2 py-1 rounded-lg bg-[#1d2130] border border-white/15 text-white"
                        />
                        <input
                          type="text"
                          value={newLogCommit}
                          onChange={(e) => setNewLogCommit(e.target.value)}
                          placeholder="commit (opt)"
                          className="w-24 px-2 py-1 rounded-lg bg-[#1d2130] border border-white/15 text-white font-mono"
                        />
                        <button
                          type="button"
                          disabled={addingLog || !newLogText.trim()}
                          onClick={() => void handleAddLog()}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold cursor-pointer"
                        >
                          + Add entry
                        </button>
                      </div>
                      {drawerLogs.length > 0 && (
                        <div className="space-y-1">
                          {drawerLogs.map((l) => (
                            <div
                              key={l.id}
                              className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/10"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-sky-300 mr-1.5">{l.entry_date}</span>
                                <span className="text-slate-100 break-words">{l.text}</span>
                                {l.commit && (
                                  <code className="ml-1.5 px-1 py-0.2 rounded bg-black/40 text-slate-400 text-[10px]">
                                    {l.commit}
                                  </code>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteLog(l.id)}
                                aria-label="Delete changelog entry"
                                className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between gap-2">
              {draft.id ? (
                <button
                  type="button"
                  onClick={() => void handleDeleteDrawerRecord()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={drawerSaving}
                  onClick={() => void handleSaveDrawer()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {drawerSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  <span>Save</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
