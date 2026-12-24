"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Bookmark,
  Check,
  Copy,
  Edit3,
  Eye,
  Grid3X3,
  Loader2,
  Lock,
  Pill,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react"
import { toast } from "sonner"
import {
  findLinkedAlternativeConflict,
  findPillBoxSlotLinkedPairs,
  type LinkedAlternativeConflict,
} from "@/lib/meds-due"
import {
  MED_GROUP_LABELS,
  PILLBOX_DAYS,
  QUANTITY_PRESETS,
  autoFillFromSchedules,
  buildMedSyncSnapshot,
  buildSkipDoseMetadata,
  buildSlotDoseIsoTimestamp,
  buildTakeDoseMetadata,
  buildUndoDoseMetadata,
  classifyMedGroup,
  computeDoorInteractionWarnings,
  computePillBoxSyncChanges,
  copyDaySlots,
  copyDoorSlotToAllDays,
  getDateForWeekdayInCurrentWeek,
  getLocalDateStr,
  getMedDoseStateForSlot,
  getPillVisualFromMed,
  getScheduleMismatchWarning,
  getVisibleRows,
  isMedActiveForPillBox,
  isMedArchivedForPillBox,
  isMedAsNeededForPillBox,
  isMedEndedForPillBox,
  isMedOtcOrSupplement,
  isMedShortTerm,
  isPillBoxDayActionable,
  movePillBetweenDoors,
  type AutoFillPreviewResult,
  type DayOfWeek,
  type MedGroupKey,
  type MedSyncSnapshotMap,
  type PillBoxDisplayItem,
  type PillBoxLayoutSnapshot,
  type PillBoxMedDoseState,
  type PillBoxRowOrder,
  type PillBoxSlot,
  type PillBoxSyncChange,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import {
  executeMedSkipDose,
  executeMedTakeDose,
  executeMedUndoDose,
} from "@/lib/med-dose-runner"
import {
  flushPendingDoseWrites,
  loadPendingDoseWrites,
  shouldRefetchDosesOnVisibility,
} from "@/lib/med-dose-sync"
import { fetchTodayChangedMedDoses } from "@/lib/med-dose-sync-api"
import {
  clearLegacyLocalPillBoxKeys,
  createPillBoxLayoutSnapshot,
  deletePillBoxLayoutSnapshot,
  enqueueOfflinePillBoxSave,
  fetchMyPillBox,
  fetchPillBoxLayouts,
  flushOfflinePillBoxQueue,
  isLocalPillBoxMigrated,
  isOfflineNetworkError,
  loadOfflinePillBoxQueue,
  loadRecentlyUsedPillBoxMeds,
  loadWeeklyTakenMap,
  markLocalPillBoxMigrated,
  readLegacyLocalPillBoxData,
  recordRecentlyUsedPillBoxMed,
  saveMyPillBoxLayout,
  saveMyPillBoxSettings,
  saveWeeklyTakenMap,
  type MyPillBoxData,
} from "@/lib/pillbox-api"
import {
  buildLocalMigrationPlan,
  detectRemoteChangeConflict,
  formatSyncClockTime,
  shouldRefetchOnVisibilityChange,
  type LocalMigrationPlan,
} from "@/lib/pillbox-sync"
import { getMedCategory } from "@/lib/medication-export"
import { calculatePillCountEstimate, isMedLowStockCalculated } from "@/lib/pill-count"
import {
  formatPossibleInteractionText,
  runCachedInteractionCheck,
} from "@/lib/med-interactions"
import { PillSvg } from "./pill-svg"
import { PillBoxOrganizer, type AddableMedOption } from "./pillbox-organizer"
import { PillBoxGridEditor } from "./pillbox-grid-editor"
import { PillBoxFillGuide } from "./pillbox-fill-guide"
import { PillBoxOtherPersonTab } from "./pillbox-other-person-tab"

export interface PillBoxModalProps {
  isOpen: boolean
  mode?: "modal" | "page"
  initialSubView?: "organizer" | "setup" | "grid"
  highlightDoorParam?: string | null
  onClose: () => void
  onGoToMeds?: () => void
  userId?: string | null
  isLocked?: boolean
  allMedRecords: any[]
  updateItem?: (id: string, updates: any) => Promise<any>
  onOpenAddMed: () => void
  onOpenEditMed: (med: any) => void
}

const PILLBOX_PHONE_LAYOUT_STORAGE_KEY = "slh_pillbox_phone_layout_v1"
const PILLBOX_LAST_SUBVIEW_STORAGE_KEY = "slh_pillbox_last_subview_v1"

const GROUP_ORDER: MedGroupKey[] = [
  "scheduled",
  "as_needed",
  "otc_supplements",
  "short_term",
  "ended_archived",
]

export function PillBoxModal({
  isOpen,
  mode = "modal",
  initialSubView = "organizer",
  highlightDoorParam = null,
  onClose,
  onGoToMeds,
  userId,
  isLocked = false,
  allMedRecords,
  updateItem,
  onOpenAddMed,
  onOpenEditMed,
}: PillBoxModalProps) {
  const [activeTab, setActiveTab] = useState<"mine" | "other">("mine")
  const [subView, setSubView] = useState<"organizer" | "setup" | "grid" | "guide">(initialSubView)
  const [editMode, setEditMode] = useState(false)
  const [optimisticMetaByMedId, setOptimisticMetaByMedId] = useState<Record<string, any>>({})
  const [busyDoseKeys, setBusyDoseKeys] = useState<Record<string, boolean>>({})

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  // Settings
  const [includeAfternoon, setIncludeAfternoon] = useState(false)
  const [rowOrder, setRowOrder] = useState<PillBoxRowOrder>("morning_first")
  const [showInteractionWarnings, setShowInteractionWarnings] = useState(false)
  const [syncViewPrefs, setSyncViewPrefs] = useState(false)
  const [phoneLayout, setPhoneLayout] = useState<"portrait" | "landscape">("portrait")
  const [replaySignal, setReplaySignal] = useState(0)
  const [afternoonHiddenNotice, setAfternoonHiddenNotice] = useState<string | null>(null)
  const [medSnapshot, setMedSnapshot] = useState<MedSyncSnapshotMap>({})

  // Cross-device sync status, offline queue, conflict prompt & one-time upload
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [lastRemoteUpdatedAt, setLastRemoteUpdatedAt] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null)
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0)
  const [pendingDoseCount, setPendingDoseCount] = useState(0)
  const [doseSavedVisible, setDoseSavedVisible] = useState(false)
  const doseSavedTimerRef = React.useRef<number | null>(null)
  const [remoteConflictData, setRemoteConflictData] = useState<MyPillBoxData | null>(null)
  const [localMigrationPlan, setLocalMigrationPlan] = useState<LocalMigrationPlan | null>(null)
  const hiddenAtRef = React.useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const saved = window.localStorage.getItem(PILLBOX_PHONE_LAYOUT_STORAGE_KEY)
      if (saved === "landscape" || saved === "portrait") {
        setPhoneLayout(saved)
      }
      if (initialSubView === "organizer") {
        const lastView = window.localStorage.getItem(PILLBOX_LAST_SUBVIEW_STORAGE_KEY)
        if (lastView === "grid" || lastView === "organizer") {
          setSubView(lastView)
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [initialSubView])

  useEffect(() => {
    if (typeof window === "undefined") return
    if (subView === "organizer" || subView === "grid") {
      try {
        window.localStorage.setItem(PILLBOX_LAST_SUBVIEW_STORAGE_KEY, subView)
      } catch {
        // Ignore storage errors
      }
      if (syncViewPrefs && userId && !loading) {
        void saveMyPillBoxSettings(userId, { lastSubview: subView })
      }
    }
  }, [subView, syncViewPrefs, userId, loading])

  const handleChangePhoneLayout = (nextLayout: "portrait" | "landscape") => {
    setPhoneLayout(nextLayout)
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(PILLBOX_PHONE_LAYOUT_STORAGE_KEY, nextLayout)
      } catch {
        // Ignore storage errors
      }
    }
  }
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false)

  // Saved vs Draft slots + Undo/Redo stack
  const [savedSlots, setSavedSlots] = useState<PillBoxSlot[]>([])
  const [draftSlots, setDraftSlots] = useState<PillBoxSlot[]>([])
  const [undoStack, setUndoStack] = useState<PillBoxSlot[][]>([])
  const [redoStack, setRedoStack] = useState<PillBoxSlot[][]>([])
  const [dirty, setDirty] = useState(false)
  const [otherPersonDirty, setOtherPersonDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  // Sync Banner ignored items for current session
  const [ignoredSyncIds, setIgnoredSyncIds] = useState<string[]>([])
  const [syncExpanded, setSyncExpanded] = useState(false)

  // Setup & Grid filters
  const [searchQuery, setSearchQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("ALL")
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "scheduled" | "as_needed" | "otc_supplements" | "short_term" | "in_box" | "not_placed"
  >("ALL")
  const [showEndedArchived, setShowEndedArchived] = useState(false)

  // Edit mode tray + tap-to-place + copy drag mode
  const [traySearch, setTraySearch] = useState("")
  const [selectedTrayMedId, setSelectedTrayMedId] = useState<string | null>(null)
  const [copyDragMode, setCopyDragMode] = useState(false)
  const [recentMedIds, setRecentMedIds] = useState<string[]>([])

  // Bulk actions panel
  const [showBulkPanel, setShowBulkPanel] = useState(false)
  const [bulkFromDay, setBulkFromDay] = useState<DayOfWeek>(1)
  const [bulkTargetDays, setBulkTargetDays] = useState<DayOfWeek[]>([2, 3, 4, 5])
  const [bulkCopySlot, setBulkCopySlot] = useState<PillBoxTimeSlot>("morning")
  const [bulkClearDay, setBulkClearDay] = useState<DayOfWeek>(1)
  const [bulkClearSlot, setBulkClearSlot] = useState<PillBoxTimeSlot>("morning")

  // Layout Snapshots panel
  const [showLayoutsPanel, setShowLayoutsPanel] = useState(false)
  const [layouts, setLayouts] = useState<PillBoxLayoutSnapshot[]>([])
  const [layoutsLoading, setLayoutsLoading] = useState(false)
  const [layoutsMissingTable, setLayoutsMissingTable] = useState(false)
  const [newLayoutName, setNewLayoutName] = useState("")
  const [newLayoutDate, setNewLayoutDate] = useState(() => getLocalDateStr())
  const [savingLayoutSnap, setSavingLayoutSnap] = useState(false)

  // Auto-fill preview
  const [autoFillPreview, setAutoFillPreview] = useState<AutoFillPreviewResult | null>(null)

  // Local weekly "Taken" checkboxes
  const [takenMap, setTakenMap] = useState<Record<string, boolean>>({})

  // Push a new draft state onto Undo stack
  const applyDraftChange = useCallback(
    (updater: (prev: PillBoxSlot[]) => PillBoxSlot[]) => {
      setDraftSlots((prev) => {
        const next = updater(prev)
        if (next === prev) return prev
        setUndoStack((u) => [...u.slice(-39), prev])
        setRedoStack([])
        setDirty(true)
        return next
      })
    },
    []
  )

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u
      const prevSnapshot = u[u.length - 1]
      setDraftSlots((current) => {
        setRedoStack((r) => [...r.slice(-39), current])
        return prevSnapshot
      })
      setDirty(true)
      return u.slice(0, -1)
    })
  }, [])

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r
      const nextSnapshot = r[r.length - 1]
      setDraftSlots((current) => {
        setUndoStack((u) => [...u.slice(-39), current])
        return nextSnapshot
      })
      setDirty(true)
      return r.slice(0, -1)
    })
  }, [])

  const hasUnsavedChanges =
    (activeTab === "mine" && dirty) || (activeTab === "other" && otherPersonDirty) || dirty || otherPersonDirty

  const handleRequestClose = useCallback(() => {
    if (hasUnsavedChanges) {
      if (!confirm("You have unsaved Pill Box changes. Leave without saving?")) {
        return
      }
    }
    onClose()
  }, [hasUnsavedChanges, onClose])

  const handleGoToMedsClick = useCallback(() => {
    if (hasUnsavedChanges) {
      if (!confirm("You have unsaved Pill Box changes. Leave without saving?")) {
        return
      }
    }
    if (onGoToMeds) {
      onGoToMeds()
    } else {
      onClose()
    }
  }, [hasUnsavedChanges, onGoToMeds, onClose])

  // Reset transient filters when modal opens
  useEffect(() => {
    if (isOpen) {
      setSubView(initialSubView)
      setEditMode(initialSubView === "setup" || initialSubView === "grid")
      setActiveTab("mine")
      setAutoFillPreview(null)
      setSearchQuery("")
      setCategoryFilter("ALL")
      setStatusFilter("ALL")
      setShowEndedArchived(false)
      setSelectedTrayMedId(null)
      setShowBulkPanel(false)
      setShowLayoutsPanel(false)
      setShowSettingsDrawer(false)
      setIgnoredSyncIds([])
      setRecentMedIds(loadRecentlyUsedPillBoxMeds(userId))
    }
  }, [isOpen, initialSubView, userId])

  // Keyboard shortcuts: Esc (modal only), Ctrl+Z, Ctrl+Y
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mode === "modal") {
        e.preventDefault()
        handleRequestClose()
        return
      }
      const targetTag = (e.target as HTMLElement | null)?.tagName?.toLowerCase()
      if (targetTag === "input" || targetTag === "textarea" || targetTag === "select") return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault()
          handleUndo()
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))
      ) {
        if (redoStack.length > 0) {
          e.preventDefault()
          handleRedo()
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, handleRequestClose, handleUndo, handleRedo, undoStack.length, redoStack.length])

  const activeMeds = useMemo(
    () => allMedRecords.filter((m) => isMedActiveForPillBox(m)),
    [allMedRecords]
  )

  const medById = useMemo(() => {
    const map = new Map<string, any>()
    for (const m of allMedRecords) {
      if (m?.id) map.set(String(m.id), m)
    }
    return map
  }, [allMedRecords])

  // Count how many prescriptions share the same normalized drug name (so we show prescriber & start date)
  const sameNameCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of allMedRecords) {
      const k = String(m.title || "").trim().toLowerCase()
      if (k) counts.set(k, (counts.get(k) || 0) + 1)
    }
    return counts
  }, [allMedRecords])

  // Apply remote cloud data onto local state
  const applyRemotePillBoxData = useCallback(
    (res: MyPillBoxData) => {
      setIncludeAfternoon(res.includeAfternoon)
      setRowOrder(res.rowOrder)
      setShowInteractionWarnings(res.showInteractionWarnings)
      setSyncViewPrefs(Boolean(res.syncViewPrefs))
      setMedSnapshot(res.medSnapshot || {})
      setMissingTable(Boolean(res.missingTable))
      setError(res.error || null)
      setSavedSlots(res.slots)
      setDraftSlots(res.slots)
      setUndoStack([])
      setRedoStack([])
      setDirty(false)
      if (res.syncViewPrefs && res.lastSubview && initialSubView === "organizer") {
        setSubView(res.lastSubview)
      }
      if (res.syncViewPrefs && Array.isArray(res.recentMedIds) && res.recentMedIds.length > 0) {
        setRecentMedIds(res.recentMedIds)
      }
      setLastRemoteUpdatedAt(res.updatedAt || null)
      setLastSyncedAt(res.lastSyncedAt || new Date().toISOString())
      setRemoteConflictData(null)
    },
    [initialSubView]
  )

  // Fetch on open / manual refresh / >60s tab return (zero polling, zero realtime)
  const loadMyPillBox = async (
    force = false,
    options?: { incremental?: boolean; isBackgroundRefresh?: boolean }
  ) => {
    if (!userId || isLocked) {
      setLoading(false)
      return
    }
    if (options?.isBackgroundRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setError(null)
    }

    // Flush any queued offline saves first when back online
    const queued = loadOfflinePillBoxQueue(userId)
    setPendingOfflineCount(queued.length)
    if (queued.length > 0 && (typeof navigator === "undefined" || navigator.onLine !== false)) {
      const flushed = await flushOfflinePillBoxQueue(userId)
      setPendingOfflineCount(flushed.failed)
      if (flushed.flushed > 0) {
        toast.success("Synced offline Pill Box changes")
      }
    }

    const sinceIso = options?.incremental && lastRemoteUpdatedAt ? lastRemoteUpdatedAt : null
    const res = await fetchMyPillBox(userId, force, sinceIso)

    if (options?.isBackgroundRefresh && !res.error) {
      const conflict = detectRemoteChangeConflict({
        lastSyncedAt: lastRemoteUpdatedAt,
        remoteUpdatedAt: res.updatedAt,
        isDirtyEditing: dirty,
      })
      if (conflict.needsUserPrompt) {
        setRemoteConflictData(res)
        setRefreshing(false)
        return
      }
      if (conflict.remoteIsNewer) {
        applyRemotePillBoxData(res)
        toast.info("Updated from another device")
        setRefreshing(false)
        return
      }
      setLastSyncedAt(res.lastSyncedAt || new Date().toISOString())
      setRefreshing(false)
      return
    }

    applyRemotePillBoxData(res)
    setTakenMap(loadWeeklyTakenMap(userId, "mine"))

    // One-time local-to-cloud upload check (only if not yet migrated)
    if (!res.error && !res.missingTable && !isLocalPillBoxMigrated(userId)) {
      const legacyLocal = readLegacyLocalPillBoxData(userId)
      const plan = buildLocalMigrationPlan(legacyLocal, {
        rowOrder: res.rowOrder,
        lastSubview: res.lastSubview ?? null,
        recentMedIds: res.recentMedIds || [],
        updatedAt: res.updatedAt || null,
      })
      setLocalMigrationPlan(plan.hasUploadableData ? plan : null)
    }

    setLoading(false)
    setRefreshing(false)
  }

  const flashDoseSaved = useCallback(() => {
    setDoseSavedVisible(true)
    if (typeof window !== "undefined") {
      if (doseSavedTimerRef.current) window.clearTimeout(doseSavedTimerRef.current)
      doseSavedTimerRef.current = window.setTimeout(() => {
        setDoseSavedVisible(false)
        doseSavedTimerRef.current = null
      }, 3000)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (doseSavedTimerRef.current && typeof window !== "undefined") {
        window.clearTimeout(doseSavedTimerRef.current)
      }
    }
  }, [])

  // Flush any queued offline/failed dose writes and refetch ONLY today's changed dose records
  const syncTodayDoses = useCallback(
    async (options?: { showRemoteNotice?: boolean }) => {
      if (!userId || isLocked) return
      const queuedBefore = loadPendingDoseWrites(userId)
      setPendingDoseCount(queuedBefore.length)

      if (
        queuedBefore.length > 0 &&
        updateItem &&
        (typeof navigator === "undefined" || navigator.onLine !== false)
      ) {
        const flushed = await flushPendingDoseWrites(userId, async (entry) => {
          const res = await updateItem(entry.medId, { item_metadata: entry.item_metadata })
          return res !== false
        })
        setPendingDoseCount(flushed.remaining)
        if (flushed.flushed > 0) {
          for (const entry of flushed.flushedEntries) {
            setOptimisticMetaByMedId((prev) => {
              if (!(entry.medId in prev)) return prev
              const next = { ...prev }
              delete next[entry.medId]
              return next
            })
          }
          flashDoseSaved()
        }
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) return

      const res = await fetchTodayChangedMedDoses(userId, { localMeds: allMedRecords })
      if (res.ok) {
        setLastSyncedAt(res.maxUpdatedAt || new Date().toISOString())
        if (res.changedCount > 0) {
          setOptimisticMetaByMedId((prev) => {
            if (Object.keys(prev).length === 0) return prev
            const next = { ...prev }
            for (const rec of res.updatedRecords) {
              if (rec?.id && String(rec.id) in next) {
                delete next[String(rec.id)]
              }
            }
            return next
          })
          if (options?.showRemoteNotice) {
            toast.info("Updated from another device")
          }
        }
      }
    },
    [userId, isLocked, updateItem, allMedRecords, flashDoseSaved]
  )

  useEffect(() => {
    if (isOpen && !isLocked) {
      void loadMyPillBox(true)
      void syncTodayDoses({ showRemoteNotice: false })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userId, isLocked])

  // Refetch doses after >=10s hidden (shortened from 60s for dose records only); keep Pill Box layout at 60s
  useEffect(() => {
    if (!isOpen || isLocked || !userId || typeof document === "undefined") return
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now()
      } else if (document.visibilityState === "visible") {
        const now = Date.now()
        if (shouldRefetchDosesOnVisibility(hiddenAtRef.current, now)) {
          void syncTodayDoses({ showRemoteNotice: true })
        }
        if (shouldRefetchOnVisibilityChange(hiddenAtRef.current, now)) {
          void loadMyPillBox(true, { incremental: true, isBackgroundRefresh: true })
        }
        hiddenAtRef.current = null
      }
    }
    const onOnline = () => {
      void syncTodayDoses({ showRemoteNotice: true })
      void loadMyPillBox(true, { incremental: true, isBackgroundRefresh: true })
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", onOnline)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isLocked, userId, dirty, lastRemoteUpdatedAt, syncTodayDoses])

  const handleToggleSyncViewPrefs = async (nextVal: boolean) => {
    setSyncViewPrefs(nextVal)
    if (!userId) return
    const res = await saveMyPillBoxSettings(userId, {
      syncViewPrefs: nextVal,
      ...(nextVal
        ? {
            lastSubview: subView === "grid" ? "grid" : "organizer",
            recentMedIds,
          }
        : {}),
    })
    if (res.queuedOffline) {
      setPendingOfflineCount(loadOfflinePillBoxQueue(userId).length)
      toast.info("Saved on this device; will sync when online")
      return
    }
    if (!res.ok) {
      setSaveErrorMsg(res.error || "Could not save view preference sync setting")
      toast.error(res.error || "Could not save view preference sync setting")
      return
    }
    setSaveErrorMsg(null)
    if (res.updatedAt) {
      setLastRemoteUpdatedAt(res.updatedAt)
      setLastSyncedAt(res.updatedAt)
    }
  }

  const handleUploadLegacyLocalData = async () => {
    if (!userId || !localMigrationPlan) return
    const res = await saveMyPillBoxSettings(userId, {
      rowOrder: localMigrationPlan.mergedRowOrder,
      lastSubview: localMigrationPlan.mergedLastSubview,
      recentMedIds: localMigrationPlan.mergedRecentMedIds,
      syncViewPrefs: true,
    })
    if (!res.ok) {
      toast.error(res.error || "Could not upload local data")
      return
    }
    setRowOrder(localMigrationPlan.mergedRowOrder)
    setRecentMedIds(localMigrationPlan.mergedRecentMedIds)
    setSyncViewPrefs(true)
    if (res.updatedAt) {
      setLastRemoteUpdatedAt(res.updatedAt)
      setLastSyncedAt(res.updatedAt)
    }
    markLocalPillBoxMigrated(userId)
    setLocalMigrationPlan(null)
    if (confirm("Uploaded to your account! Remove the old local browser copy now?")) {
      clearLegacyLocalPillBoxKeys(userId)
    }
    toast.success("Local pill box data uploaded and merged")
  }

  // Sync Banner changes (computed purely without altering slots automatically)
  const syncChanges: PillBoxSyncChange[] = useMemo(() => {
    if (loading || error || missingTable) return []
    const all = computePillBoxSyncChanges(allMedRecords, draftSlots, medSnapshot)
    return all.filter((c) => !ignoredSyncIds.includes(c.id))
  }, [loading, error, missingTable, allMedRecords, draftSlots, medSnapshot, ignoredSyncIds])

  // Active slots shown in Organizer: draftSlots when in Edit mode or dirty, else savedSlots
  const displayedSlots = dirty || editMode ? draftSlots : savedSlots

  // Slot counts per medication
  const slotCountByMedId = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of displayedSlots) {
      map.set(s.medication_id, (map.get(s.medication_id) || 0) + 1)
    }
    return map
  }, [displayedSlots])

  // Per-med schedule mismatch warnings
  const mismatchByMedId = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const med of allMedRecords) {
      if (!med?.id) continue
      const medId = String(med.id)
      const slotsForMed = displayedSlots.filter((s) => s.medication_id === medId)
      map.set(medId, getScheduleMismatchWarning(med, slotsForMed))
    }
    return map
  }, [allMedRecords, displayedSlots])

  // Compartment display map (including low-supply flag & schedule mismatch)
  const effectiveMedById = useMemo(() => {
    const map = new Map<string, any>()
    for (const m of allMedRecords) {
      if (!m?.id) continue
      const id = String(m.id)
      const optMeta = optimisticMetaByMedId[id]
      map.set(id, optMeta ? { ...m, item_metadata: optMeta } : m)
    }
    return map
  }, [allMedRecords, optimisticMetaByMedId])

  const slotsByMedDay = useMemo(() => {
    const map = new Map<string, PillBoxTimeSlot[]>()
    for (const s of displayedSlots) {
      const k = `${s.medication_id}:${s.day_of_week}`
      const arr = map.get(k) || []
      if (!arr.includes(s.time_slot)) arr.push(s.time_slot)
      map.set(k, arr)
    }
    return map
  }, [displayedSlots])

  const doseStateMap = useMemo(() => {
    const out: Record<string, Record<string, PillBoxMedDoseState>> = {}
    const now = new Date()
    for (const s of displayedSlots) {
      const med = effectiveMedById.get(s.medication_id)
      if (!med) continue
      const doorKey = `${s.day_of_week}:${s.time_slot}`
      if (!out[doorKey]) out[doorKey] = {}
      const dateStr = getDateForWeekdayInCurrentWeek(s.day_of_week, now)
      const medSlotsOnDay = slotsByMedDay.get(`${s.medication_id}:${s.day_of_week}`)
      out[doorKey][String(med.id)] = getMedDoseStateForSlot(
        med,
        dateStr,
        s.time_slot,
        medSlotsOnDay
      )
    }
    return out
  }, [displayedSlots, effectiveMedById, slotsByMedDay])

  const compartmentMap = useMemo(() => {
    const map: Record<string, PillBoxDisplayItem[]> = {}
    for (const s of displayedSlots) {
      const med = effectiveMedById.get(s.medication_id)
      if (!med) continue
      const visual = getPillVisualFromMed(med)
      const estimate = calculatePillCountEstimate(med.item_metadata)
      const lowStock = isMedLowStockCalculated(med.item_metadata)
      const key = `${s.day_of_week}:${s.time_slot}`
      if (!map[key]) map[key] = []
      map[key].push({
        id: String(med.id),
        name: String(med.title || "Medication"),
        strength: String(med.item_metadata?.dosage || "").trim(),
        quantity: s.quantity,
        shape: visual.shape,
        primaryColor: visual.primaryColor,
        secondaryColor: visual.secondaryColor,
        labelColor: visual.labelColor,
        imprint: visual.imprint,
        route: String(med.item_metadata?.route || "").trim() || null,
        photoUrl:
          String(
            med.item_metadata?.photoUrl ||
              med.item_metadata?.pillPhoto ||
              med.item_metadata?.imageUrl ||
              ""
          ).trim() || null,
        notes:
          String(med.item_metadata?.rxInstructions || med.item_metadata?.notes || "").trim() || null,
        needsDesignHint: visual.needsDesignHint,
        isLowStock: lowStock,
        lowStockRemaining: estimate?.tracked ? estimate.remaining : null,
        mismatchWarning: mismatchByMedId.get(String(med.id)) || null,
      })
    }
    return map
  }, [displayedSlots, effectiveMedById, mismatchByMedId])

  // Optional label-based interaction warnings + ALWAYS-ON linked "Used instead of" pair warnings per door
  const doorWarnings = useMemo(() => {
    const out: Record<string, Array<{ message: string; excerpt?: string }>> = {}

    // 1. Linked "Used instead of" pairs placed in the same slot
    const idsByDoor = new Map<string, string[]>()
    for (const s of displayedSlots) {
      const k = `${s.day_of_week}:${s.time_slot}`
      const arr = idsByDoor.get(k) || []
      arr.push(String(s.medication_id))
      idsByDoor.set(k, arr)
    }
    for (const [doorKey, ids] of idsByDoor.entries()) {
      const linkedPairs = findPillBoxSlotLinkedPairs(ids, allMedRecords)
      if (linkedPairs.length > 0) {
        out[doorKey] = linkedPairs
      }
    }

    if (!showInteractionWarnings) return out
    const placedIds = Array.from(new Set(displayedSlots.map((s) => s.medication_id)))
    const placedActiveMeds = placedIds
      .map((id) => medById.get(id))
      .filter((m): m is any => Boolean(m && isMedActiveForPillBox(m)))

    if (placedActiveMeds.length < 2) return out

    const targets = placedActiveMeds.map((m) => ({
      id: String(m.id),
      name: String(m.title || ""),
      genericName: String(m.item_metadata?.genericName || ""),
      drugClass: String(m.item_metadata?.drugClass || ""),
      isPreview: false,
      savedInteractionsText: String(m.item_metadata?.interactions || ""),
    }))
    const report = runCachedInteractionCheck(targets)
    if (!report.flags.length) return out

    const pairs: Array<{ medIdA: string; medIdB: string; message: string; excerpt?: string }> = []
    for (const flag of report.flags) {
      const medA = placedActiveMeds.find(
        (m) => String(m.title || "").trim().toLowerCase() === flag.medA.trim().toLowerCase()
      )
      const medB = placedActiveMeds.find(
        (m) => String(m.title || "").trim().toLowerCase() === flag.medB.trim().toLowerCase()
      )
      if (medA && medB && medA.id !== medB.id) {
        pairs.push({
          medIdA: String(medA.id),
          medIdB: String(medB.id),
          message: formatPossibleInteractionText(flag),
          excerpt: flag.excerpt,
        })
      }
    }
    const labelWarnings = computeDoorInteractionWarnings(displayedSlots, pairs)
    for (const [k, list] of Object.entries(labelWarnings)) {
      out[k] = [...(out[k] || []), ...list]
    }
    return out
  }, [showInteractionWarnings, displayedSlots, medById, allMedRecords])

  // ALL medications available for "+ Add pill" pickers & Edit tray
  const allAddableMeds: AddableMedOption[] = useMemo(() => {
    const base = showEndedArchived ? allMedRecords : activeMeds
    return base.map((m) => {
      const visual = getPillVisualFromMed(m)
      const qtyNum = Number(m.item_metadata?.pillsPerDose)
      const statusChip = !isMedActiveForPillBox(m)
        ? isMedArchivedForPillBox(m)
          ? "Archived"
          : "Ended"
        : isMedAsNeededForPillBox(m)
          ? "As needed"
          : isMedOtcOrSupplement(m)
            ? "OTC"
            : isMedShortTerm(m)
              ? "Short-term"
              : "Active"
      return {
        id: String(m.id),
        name: String(m.title || "Medication"),
        strength: String(m.item_metadata?.dosage || "").trim(),
        frequency: String(m.item_metadata?.frequency || "").trim(),
        shape: visual.shape,
        primaryColor: visual.primaryColor,
        secondaryColor: visual.secondaryColor,
        labelColor: visual.labelColor,
        imprint: visual.imprint,
        statusChip,
        defaultQuantity: Number.isFinite(qtyNum) && qtyNum > 0 ? String(qtyNum) : "1",
      }
    })
  }, [allMedRecords, activeMeds, showEndedArchived])

  const trayFilteredMeds = useMemo(() => {
    const q = traySearch.trim().toLowerCase()
    const recentRank = new Map<string, number>()
    recentMedIds.forEach((id, idx) => recentRank.set(id, idx))
    return [...allAddableMeds]
      .filter((m) => {
        if (!q) return true
        return (
          m.name.toLowerCase().includes(q) ||
          m.strength.toLowerCase().includes(q) ||
          m.frequency.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const ra = recentRank.has(a.id) ? recentRank.get(a.id)! : 9999
        const rb = recentRank.has(b.id) ? recentRank.get(b.id)! : 9999
        if (ra !== rb) return ra - rb
        return a.name.localeCompare(b.name)
      })
  }, [allAddableMeds, recentMedIds, traySearch])

  const allCategories = useMemo(() => {
    const set = new Set<string>()
    for (const m of allMedRecords) {
      const c = getMedCategory(m)
      if (c) set.add(c)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [allMedRecords])

  // Filtered meds for Setup & Grid tabs
  const setupFilteredMeds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = showEndedArchived ? allMedRecords : activeMeds
    return base.filter((m) => {
      if (categoryFilter !== "ALL" && getMedCategory(m) !== categoryFilter) return false
      const grp = classifyMedGroup(m)
      const count = slotCountByMedId.get(String(m.id)) || 0
      if (statusFilter === "in_box" && count === 0) return false
      if (statusFilter === "not_placed" && count > 0) return false
      if (
        statusFilter !== "ALL" &&
        statusFilter !== "in_box" &&
        statusFilter !== "not_placed" &&
        grp !== statusFilter
      ) {
        return false
      }
      if (!q) return true
      const name = String(m.title || "").toLowerCase()
      const strength = String(m.item_metadata?.dosage || "").toLowerCase()
      const generic = String(m.item_metadata?.genericName || "").toLowerCase()
      const prescriber = String(m.item_metadata?.prescribedBy || "").toLowerCase()
      const cat = getMedCategory(m).toLowerCase()
      return (
        name.includes(q) ||
        strength.includes(q) ||
        generic.includes(q) ||
        prescriber.includes(q) ||
        cat.includes(q)
      )
    })
  }, [
    allMedRecords,
    activeMeds,
    showEndedArchived,
    categoryFilter,
    statusFilter,
    slotCountByMedId,
    searchQuery,
  ])

  const groupedSetupMeds = useMemo(() => {
    const groups: Record<MedGroupKey, any[]> = {
      scheduled: [],
      as_needed: [],
      otc_supplements: [],
      short_term: [],
      ended_archived: [],
    }
    for (const m of setupFilteredMeds) {
      groups[classifyMedGroup(m)].push(m)
    }
    return GROUP_ORDER.map((key) => ({
      key,
      label: MED_GROUP_LABELS[key],
      items: groups[key],
    })).filter((g) => g.items.length > 0)
  }, [setupFilteredMeds])

  const orderedSlots = useMemo(
    () => getVisibleRows(includeAfternoon, rowOrder),
    [includeAfternoon, rowOrder]
  )

  // Settings handlers
  const handleToggleAfternoon = async (nextVal: boolean) => {
    if (!nextVal) {
      const afternoonSlotCount = displayedSlots.filter((s) => s.time_slot === "afternoon").length
      if (afternoonSlotCount > 0) {
        const msg = `Afternoon row hidden — ${afternoonSlotCount} Afternoon placement${afternoonSlotCount === 1 ? "" : "s"} kept safely and will reappear if you turn Afternoon back on.`
        setAfternoonHiddenNotice(msg)
        toast.warning(msg)
      } else {
        setAfternoonHiddenNotice(null)
      }
    } else {
      setAfternoonHiddenNotice(null)
    }
    setIncludeAfternoon(nextVal)
    if (!userId) return
    const res = await saveMyPillBoxSettings(userId, { includeAfternoon: nextVal })
    if (!res.ok) toast.error(res.error || "Could not save Afternoon setting")
  }

  const handleChangeRowOrder = async (nextOrder: PillBoxRowOrder) => {
    setRowOrder(nextOrder)
    if (!userId) return
    const res = await saveMyPillBoxSettings(userId, { rowOrder: nextOrder })
    if (!res.ok) toast.error(res.error || "Could not save row order")
  }

  const handleToggleInteractionWarnings = async (nextVal: boolean) => {
    setShowInteractionWarnings(nextVal)
    if (!userId) return
    const res = await saveMyPillBoxSettings(userId, { showInteractionWarnings: nextVal })
    if (!res.ok) toast.error(res.error || "Could not save interaction warning setting")
  }

  const handleToggleTaken = (key: string) => {
    setTakenMap((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      saveWeeklyTakenMap(userId || undefined, "mine", next)
      return next
    })
  }

  // Real Take / Skip / Undo / Take All handlers (same code path as normal Meds view)
  const setDoseBusy = (busyKey: string, val: boolean) => {
    setBusyDoseKeys((prev) => {
      if (val) return { ...prev, [busyKey]: true }
      const next = { ...prev }
      delete next[busyKey]
      return next
    })
  }

  const clearOptimisticMed = (medId: string) => {
    setOptimisticMetaByMedId((prev) => {
      if (!(medId in prev)) return prev
      const next = { ...prev }
      delete next[medId]
      return next
    })
  }

  const [pendingLinkedTake, setPendingLinkedTake] = useState<{
    conflict: LinkedAlternativeConflict
    medId: string
    day: DayOfWeek
    slot: PillBoxTimeSlot
  } | null>(null)

  const handleTakeMedInSlot = async (
    medId: string,
    day: DayOfWeek,
    slot: PillBoxTimeSlot,
    bypassLinkedWarn = false
  ) => {
    if (!updateItem) return
    const check = isPillBoxDayActionable(day, new Date(), true)
    if (!check.allowed) {
      toast.info(check.disabledReason || "Not available yet")
      return
    }
    const med = effectiveMedById.get(medId)
    if (!med) return
    const busyKey = `${day}:${slot}:${medId}`
    if (busyDoseKeys[busyKey]) return

    if (!bypassLinkedWarn) {
      const conflict = findLinkedAlternativeConflict(med, Array.from(effectiveMedById.values()))
      if (conflict) {
        setPendingLinkedTake({ conflict, medId, day, slot })
        return
      }
    }

    const now = new Date()
    const isoTimestamp = buildSlotDoseIsoTimestamp(day, slot, med, now)
    const medSlotsOnDay = slotsByMedDay.get(`${medId}:${day}`)
    const slotObj = displayedSlots.find(
      (s) => s.medication_id === medId && s.day_of_week === day && s.time_slot === slot
    )
    const parsedQty = slotObj ? parseFloat(slotObj.quantity) : NaN
    const doseQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : undefined

    const preview = buildTakeDoseMetadata(med, {
      isoTimestamp,
      doseQty,
      pillboxSlot: slot,
      dateStr: check.dateStr,
      medSlotsOnDay,
    })
    if (preview.duplicate || !preview.changed) return

    setDoseBusy(busyKey, true)
    setOptimisticMetaByMedId((prev) => ({ ...prev, [medId]: preview.updatedMeta }))

    const res = await executeMedTakeDose({
      med,
      updateItem,
      isoTimestamp,
      doseQty,
      pillboxSlot: slot,
      dateStr: check.dateStr,
      medSlotsOnDay,
    })
    setDoseBusy(busyKey, false)
    if (!res.ok) {
      // Keep the pill state visible and queue for Retry / online auto-sync
      setPendingDoseCount(loadPendingDoseWrites(userId).length || 1)
      return
    }
    clearOptimisticMed(medId)
    setPendingDoseCount(loadPendingDoseWrites(userId).length)
    setLastSyncedAt(new Date().toISOString())
    flashDoseSaved()
  }

  const handleSkipMedInSlot = async (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => {
    if (!updateItem) return
    const check = isPillBoxDayActionable(day, new Date(), true)
    if (!check.allowed) {
      toast.info(check.disabledReason || "Not available yet")
      return
    }
    const med = effectiveMedById.get(medId)
    if (!med) return
    const busyKey = `${day}:${slot}:${medId}`
    if (busyDoseKeys[busyKey]) return

    const now = new Date()
    const isoTimestamp = buildSlotDoseIsoTimestamp(day, slot, med, now)
    const medSlotsOnDay = slotsByMedDay.get(`${medId}:${day}`)

    const preview = buildSkipDoseMetadata(med, {
      isoTimestamp,
      reason: "Skipped",
      pillboxSlot: slot,
      dateStr: check.dateStr,
      medSlotsOnDay,
    })
    if (preview.duplicate || !preview.changed) return

    setDoseBusy(busyKey, true)
    setOptimisticMetaByMedId((prev) => ({ ...prev, [medId]: preview.updatedMeta }))

    const res = await executeMedSkipDose({
      med,
      updateItem,
      isoTimestamp,
      reason: "Skipped",
      pillboxSlot: slot,
      dateStr: check.dateStr,
      medSlotsOnDay,
    })
    setDoseBusy(busyKey, false)
    if (!res.ok) {
      // Keep the pill state visible and queue for Retry / online auto-sync
      setPendingDoseCount(loadPendingDoseWrites(userId).length || 1)
      return
    }
    clearOptimisticMed(medId)
    setPendingDoseCount(loadPendingDoseWrites(userId).length)
    setLastSyncedAt(new Date().toISOString())
    flashDoseSaved()
  }

  const handleUndoMedInSlot = async (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => {
    if (!updateItem) return
    const med = effectiveMedById.get(medId)
    if (!med) return
    const doorKey = `${day}:${slot}`
    const state = doseStateMap[doorKey]?.[medId]
    if (!state || !state.logType || typeof state.logIndex !== "number" || state.logIndex < 0) return

    const busyKey = `${day}:${slot}:${medId}`
    if (busyDoseKeys[busyKey]) return

    const preview = buildUndoDoseMetadata(med, state.logType, state.logIndex)
    if (!preview.changed) return

    setDoseBusy(busyKey, true)
    setOptimisticMetaByMedId((prev) => ({ ...prev, [medId]: preview.updatedMeta }))

    const res = await executeMedUndoDose({
      med,
      updateItem,
      logType: state.logType,
      logIndex: state.logIndex,
    })
    setDoseBusy(busyKey, false)
    if (!res.ok) {
      // Keep the pill state visible and queue for Retry / online auto-sync
      setPendingDoseCount(loadPendingDoseWrites(userId).length || 1)
      return
    }
    clearOptimisticMed(medId)
    setPendingDoseCount(loadPendingDoseWrites(userId).length)
    setLastSyncedAt(new Date().toISOString())
    flashDoseSaved()
  }

  const handleTakeAllInSlot = async (day: DayOfWeek, slot: PillBoxTimeSlot) => {
    if (!updateItem) return
    const check = isPillBoxDayActionable(day, new Date(), true)
    if (!check.allowed) {
      toast.info(check.disabledReason || "Not available yet")
      return
    }
    const doorKey = `${day}:${slot}`
    const items = compartmentMap[doorKey] || []
    const untaken = items.filter((item) => doseStateMap[doorKey]?.[item.id]?.status !== "taken")
    if (untaken.length === 0) return

    const allBusyKey = `${doorKey}:all`
    if (busyDoseKeys[allBusyKey]) return
    setDoseBusy(allBusyKey, true)
    try {
      for (const item of untaken) {
        await handleTakeMedInSlot(item.id, day, slot)
      }
    } finally {
      setDoseBusy(allBusyKey, false)
    }
  }

  // Draft slot mutation callbacks
  const hasDraftSlot = (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) =>
    draftSlots.some(
      (s) => s.medication_id === medId && s.day_of_week === day && s.time_slot === slot
    )

  const toggleDraftSlot = (med: any, day: DayOfWeek, slot: PillBoxTimeSlot) => {
    const medId = String(med.id)
    const defaultQty = String(Number(med.item_metadata?.pillsPerDose) || 1)
    applyDraftChange((prev) => {
      const exists = prev.some(
        (s) => s.medication_id === medId && s.day_of_week === day && s.time_slot === slot
      )
      if (exists) {
        return prev.filter(
          (s) => !(s.medication_id === medId && s.day_of_week === day && s.time_slot === slot)
        )
      }
      setRecentMedIds(recordRecentlyUsedPillBoxMed(userId, medId))
      return [
        ...prev,
        { medication_id: medId, day_of_week: day, time_slot: slot, quantity: defaultQty },
      ]
    })
  }

  const applyPresetDays = (med: any, days: DayOfWeek[], slots: PillBoxTimeSlot[]) => {
    const medId = String(med.id)
    const defaultQty = String(Number(med.item_metadata?.pillsPerDose) || 1)
    applyDraftChange((prev) => {
      const allPresent = days.every((d) =>
        slots.every((sl) =>
          prev.some((s) => s.medication_id === medId && s.day_of_week === d && s.time_slot === sl)
        )
      )
      if (allPresent) {
        return prev.filter(
          (s) =>
            !(s.medication_id === medId && slots.includes(s.time_slot) && days.includes(s.day_of_week))
        )
      }
      const next = [...prev]
      for (const d of days) {
        for (const sl of slots) {
          if (
            !next.some(
              (s) => s.medication_id === medId && s.day_of_week === d && s.time_slot === sl
            )
          ) {
            next.push({ medication_id: medId, day_of_week: d, time_slot: sl, quantity: defaultQty })
          }
        }
      }
      setRecentMedIds(recordRecentlyUsedPillBoxMed(userId, medId))
      return next
    })
  }

  const updateMedSlotQty = (
    medId: string,
    slot: PillBoxTimeSlot,
    qty: string,
    specificDay?: DayOfWeek
  ) => {
    applyDraftChange((prev) =>
      prev.map((s) => {
        if (s.medication_id !== medId || s.time_slot !== slot) return s
        if (specificDay !== undefined && s.day_of_week !== specificDay) return s
        return { ...s, quantity: qty }
      })
    )
  }

  const handleAddPillToDoor = (
    medId: string,
    day: DayOfWeek,
    slot: PillBoxTimeSlot,
    quantity: string
  ) => {
    applyDraftChange((prev) => {
      if (prev.some((s) => s.medication_id === medId && s.day_of_week === day && s.time_slot === slot)) {
        return prev
      }
      return [...prev, { medication_id: medId, day_of_week: day, time_slot: slot, quantity }]
    })
    setRecentMedIds(recordRecentlyUsedPillBoxMed(userId, medId))
  }

  const handleRemoveFromDoor = (medId: string, day: DayOfWeek, slot: PillBoxTimeSlot) => {
    const medName = medById.get(medId)?.title || "Medication"
    const previousSnapshot = draftSlots
    applyDraftChange((prev) =>
      prev.filter(
        (s) => !(s.medication_id === medId && s.day_of_week === day && s.time_slot === slot)
      )
    )
    toast(`Removed ${medName} from ${PILLBOX_DAYS[day].short} ${slot}`, {
      action: {
        label: "Undo",
        onClick: () => {
          setDraftSlots(previousSnapshot)
          setDirty(true)
        },
      },
    })
  }

  const handleDropMedOnDoor = (payload: {
    medId: string
    toDay: DayOfWeek
    toSlot: PillBoxTimeSlot
    fromDay?: DayOfWeek
    fromSlot?: PillBoxTimeSlot
    copyMode: boolean
  }) => {
    const { medId, toDay, toSlot, fromDay, fromSlot, copyMode } = payload
    if (fromDay !== undefined && fromSlot !== undefined) {
      applyDraftChange((prev) =>
        movePillBetweenDoors(prev, medId, fromDay, fromSlot, toDay, toSlot, copyMode)
      )
      toast.success(
        copyMode
          ? `Copied to ${PILLBOX_DAYS[toDay].short} ${toSlot}`
          : `Moved to ${PILLBOX_DAYS[toDay].short} ${toSlot}`
      )
    } else {
      const med = medById.get(medId)
      const defaultQty = String(Number(med?.item_metadata?.pillsPerDose) || 1)
      handleAddPillToDoor(medId, toDay, toSlot, defaultQty)
      toast.success(`Placed ${med?.title || "medication"} in ${PILLBOX_DAYS[toDay].short} ${toSlot}`)
    }
  }

  const handleTapPlaceSelectedMed = (day: DayOfWeek, slot: PillBoxTimeSlot) => {
    if (!selectedTrayMedId) return
    const med = medById.get(selectedTrayMedId)
    const defaultQty = String(Number(med?.item_metadata?.pillsPerDose) || 1)
    handleAddPillToDoor(selectedTrayMedId, day, slot, defaultQty)
    toast.success(`Placed ${med?.title || "medication"} in ${PILLBOX_DAYS[day].short} ${slot}`)
  }

  const handleCopyPillToTargets = (
    medId: string,
    quantity: string,
    targets: Array<{ day: DayOfWeek; slot: PillBoxTimeSlot }>
  ) => {
    applyDraftChange((prev) => {
      const next = [...prev]
      for (const t of targets) {
        if (
          !next.some(
            (s) => s.medication_id === medId && s.day_of_week === t.day && s.time_slot === t.slot
          )
        ) {
          next.push({
            medication_id: medId,
            day_of_week: t.day,
            time_slot: t.slot,
            quantity,
          })
        }
      }
      return next
    })
    toast.success(`Copied to ${targets.length} compartment${targets.length === 1 ? "" : "s"}`)
  }

  const handleClearDoor = (day: DayOfWeek, slot: PillBoxTimeSlot) => {
    if (!confirm(`Clear all pills from ${PILLBOX_DAYS[day].full} ${slot}?`)) return
    applyDraftChange((prev) =>
      prev.filter((s) => !(s.day_of_week === day && s.time_slot === slot))
    )
  }

  // Save & Discard
  const handleSaveLayout = async () => {
    if (!userId) return
    setSaving(true)
    setSaveErrorMsg(null)
    const nextSnapshot = buildMedSyncSnapshot(allMedRecords)
    const saveOpts = {
      includeAfternoon,
      rowOrder,
      showInteractionWarnings,
      medSnapshot: nextSnapshot,
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      enqueueOfflinePillBoxSave(userId, {
        kind: "layout",
        slots: draftSlots,
        options: saveOpts,
        queuedAt: new Date().toISOString(),
      })
      setPendingOfflineCount(loadOfflinePillBoxQueue(userId).length)
      setSavedSlots(draftSlots)
      setDirty(false)
      setSaving(false)
      toast.info("Saved on this device; will sync when online")
      return
    }
    const res = await saveMyPillBoxLayout(userId, draftSlots, saveOpts)
    setSaving(false)
    if (!res.ok) {
      if (isOfflineNetworkError(String(res.error || ""))) {
        enqueueOfflinePillBoxSave(userId, {
          kind: "layout",
          slots: draftSlots,
          options: saveOpts,
          queuedAt: new Date().toISOString(),
        })
        setPendingOfflineCount(loadOfflinePillBoxQueue(userId).length)
        setSavedSlots(draftSlots)
        setDirty(false)
        toast.info("Saved on this device; will sync when online")
        return
      }
      setSaveErrorMsg(res.error || "Failed to save pill box layout")
      toast.error(res.error || "Failed to save pill box layout")
      return
    }
    const nowIso = new Date().toISOString()
    setSavedSlots(res.slots)
    setDraftSlots(res.slots)
    setMedSnapshot(nextSnapshot)
    setUndoStack([])
    setRedoStack([])
    setDirty(false)
    setIgnoredSyncIds([])
    setLastRemoteUpdatedAt(nowIso)
    setLastSyncedAt(nowIso)
    toast.success("Pill box layout saved")
  }

  const handleDiscardChanges = () => {
    if (!confirm("Discard all unsaved Pill Box changes?")) return
    setDraftSlots(savedSlots)
    setUndoStack([])
    setRedoStack([])
    setDirty(false)
  }

  // Sync Banner per-item Apply / Ignore
  const handleApplySyncChange = (change: PillBoxSyncChange) => {
    if (change.kind === "deleted" || change.kind === "archived" || change.kind === "ended") {
      applyDraftChange((prev) => prev.filter((s) => s.medication_id !== change.medId))
      setIgnoredSyncIds((prev) => [...prev, change.id])
      toast.info(`Removed ${change.title} from draft. Click Save to persist.`)
    } else if (change.kind === "added" || change.kind === "schedule_changed") {
      if (change.med) {
        const preview = autoFillFromSchedules([change.med], includeAfternoon)
        if (preview.slots.length > 0) {
          applyDraftChange((prev) => [
            ...prev.filter((s) => s.medication_id !== change.medId),
            ...preview.slots,
          ])
          setIgnoredSyncIds((prev) => [...prev, change.id])
          toast.info(`Applied schedule for ${change.title} to draft. Click Save to persist.`)
        } else {
          setSubView("setup")
          setSearchQuery(change.title)
          setIgnoredSyncIds((prev) => [...prev, change.id])
          toast.info(`"${change.title}" needs manual placement — opened in Pill Setup.`)
        }
      }
    }
  }

  const handleIgnoreSyncChange = (change: PillBoxSyncChange) => {
    setIgnoredSyncIds((prev) => [...prev, change.id])
  }

  // Layout Snapshots
  const handleOpenLayoutsPanel = async () => {
    const nextOpen = !showLayoutsPanel
    setShowLayoutsPanel(nextOpen)
    if (nextOpen && userId) {
      setLayoutsLoading(true)
      const res = await fetchPillBoxLayouts(userId, false)
      setLayouts(res.layouts)
      setLayoutsMissingTable(Boolean(res.missingTable))
      setLayoutsLoading(false)
    }
  }

  const handleCreateLayoutSnapshot = async () => {
    if (!userId) return
    if (!newLayoutName.trim()) {
      toast.error("Please enter a layout name.")
      return
    }
    setSavingLayoutSnap(true)
    const res = await createPillBoxLayoutSnapshot(userId, {
      name: newLayoutName,
      saved_date: newLayoutDate || getLocalDateStr(),
      include_afternoon: includeAfternoon,
      row_order: rowOrder,
      slots: draftSlots,
    })
    setSavingLayoutSnap(false)
    if (res.error || !res.layout) {
      toast.error(res.error || "Could not save layout snapshot")
      return
    }
    setLayouts((prev) => [res.layout!, ...prev])
    setNewLayoutName("")
    toast.success(`Saved layout "${res.layout.name}"`)
  }

  const handleRestoreLayoutSnapshot = (snap: PillBoxLayoutSnapshot) => {
    if (!confirm(`Restore "${snap.name}" (${snap.saved_date}) into your draft?`)) return
    setIncludeAfternoon(snap.include_afternoon)
    setRowOrder(snap.row_order)
    applyDraftChange(() => snap.slots_json)
    setShowLayoutsPanel(false)
    toast.info(`Loaded "${snap.name}" into draft. Click Save to apply.`)
  }

  const handleDeleteLayoutSnapshot = async (snap: PillBoxLayoutSnapshot) => {
    if (!userId) return
    if (!confirm(`Delete saved layout "${snap.name}"?`)) return
    const res = await deletePillBoxLayoutSnapshot(userId, snap.id)
    if (!res.ok) {
      toast.error(res.error || "Could not delete layout")
      return
    }
    setLayouts((prev) => prev.filter((l) => l.id !== snap.id))
    toast.success(`Deleted "${snap.name}"`)
  }

  if (!isOpen) return null

  const isPageMode = mode === "page"

  const innerContent = (
      <div
        className={
          isPageMode
            ? "w-full max-w-7xl mx-auto bg-[#121520] border border-white/15 rounded-2xl shadow-xl flex flex-col overflow-hidden"
            : "w-full max-w-[96vw] xl:max-w-7xl max-h-[92vh] bg-[#121520] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        }
      >
        {/* Top Header */}
        <div className="px-3 sm:px-6 py-3 border-b border-white/10 bg-[#171b29] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2.5 w-full sm:w-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-sky-500 to-purple-600 flex items-center justify-center shadow">
                <Pill className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                  Weekly Pill Box {isPageMode ? "" : "View"}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Sun–Sat organizer, Grid &amp; Setup, Layouts, and printable Fill Guide
                </p>
              </div>
            </div>
            {!isPageMode && (
              <button
                type="button"
                onClick={handleRequestClose}
                aria-label="Close Pill Box View"
                className="sm:hidden h-9 w-9 shrink-0 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-nowrap max-w-full">
            <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab("mine")}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === "mine"
                    ? "bg-purple-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                My Pill Box
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("other")}
                className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === "other"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0 hidden min-[400px]:inline" />
                <span>Another Person</span>
              </button>
            </div>
            <button
              type="button"
              data-pillbox-meds-btn="true"
              onClick={handleGoToMedsClick}
              title="Go to Medications"
              aria-label="Go to Medications"
              className="inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/45 text-sky-100 hover:text-white text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Pill className="h-3.5 w-3.5 shrink-0" />
              <span>Meds</span>
            </button>
          </div>

          {!isPageMode && (
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close Pill Box View"
              className="hidden sm:inline-flex h-9 w-9 shrink-0 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white items-center justify-center cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Disclaimer Banner */}
        <div className="px-4 sm:px-6 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-200">
          <strong>Planning and reminder tool only.</strong> Always follow your doctor&apos;s and
          pharmacist&apos;s instructions.
        </div>

        {/* Sticky Unsaved Changes Bar (when dirty) */}
        {activeTab === "mine" && dirty && (
          <div className="px-4 sm:px-6 py-2 bg-emerald-950/70 border-b border-emerald-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-emerald-100">
              You have unsaved Pill Box changes.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-35 text-slate-100 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" /> Undo
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Y)"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-35 text-slate-100 cursor-pointer"
              >
                <Redo2 className="h-3.5 w-3.5" /> Redo
              </button>
              <button
                type="button"
                onClick={handleDiscardChanges}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-rose-500/30 text-slate-100 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Discard
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveLayout()}
                className="inline-flex items-center gap-1 px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-bold text-white cursor-pointer"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                <span>{saving ? "Saving..." : "Save"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {isLocked ? (
            <div className="py-16 flex flex-col items-center justify-center text-center gap-3 text-slate-300">
              <Lock className="h-8 w-8 text-amber-400" />
              <div className="text-sm font-bold text-white">Module is locked</div>
              <p className="text-xs text-slate-400 max-w-sm">
                Unlock Health Hub with your PIN to view or edit your Pill Box.
              </p>
            </div>
          ) : activeTab === "other" ? (
            <PillBoxOtherPersonTab
              userId={userId}
              rowOrder={rowOrder}
              onDirtyChange={setOtherPersonDirty}
            />
          ) : loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-300">
              <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
              <span className="text-sm">Loading your weekly pill box...</span>
            </div>
          ) : missingTable ? (
            <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-100 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertCircle className="h-4 w-4 text-amber-400" />
                <span>Pill Box database tables not set up yet</span>
              </div>
              <p className="text-xs text-amber-200/90">
                Run <code className="px-1 py-0.5 rounded bg-black/40">supabase/migrations/20261214_pillbox.sql</code> and{" "}
                <code className="px-1 py-0.5 rounded bg-black/40">supabase/migrations/20261214_pillbox_v2.sql</code> in the Supabase SQL Editor, then click Retry.
              </p>
              <button
                type="button"
                onClick={() => void loadMyPillBox(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : error ? (
            <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 space-y-2">
              <div className="font-bold text-sm">Could not load your pill box</div>
              <p className="text-xs">{error}</p>
              <button
                type="button"
                onClick={() => void loadMyPillBox(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : subView === "guide" ? (
            <PillBoxFillGuide
              title="My Weekly Pill Box"
              subtitle="Your active medications assigned to this organizer"
              includeAfternoon={includeAfternoon}
              rowOrder={rowOrder}
              compartmentMap={compartmentMap}
              onBack={() => setSubView("organizer")}
            />
          ) : (
            <div className="space-y-4">
              {/* Sync Banner: N changes since you set up this box */}
              {syncChanges.length > 0 && (
                <div className="rounded-xl bg-sky-950/40 border border-sky-400/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-sky-100">
                      <AlertCircle className="h-4 w-4 text-sky-400 shrink-0" />
                      <span>
                        {syncChanges.length} {syncChanges.length === 1 ? "change" : "changes"} since you set up this box
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSyncExpanded((v) => !v)}
                      className="text-xs font-semibold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                    >
                      {syncExpanded ? "Hide details" : "Review changes"}
                    </button>
                  </div>
                  {syncExpanded && (
                    <div className="space-y-1.5 pt-1 border-t border-sky-400/20">
                      {syncChanges.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-black/30 border border-white/10 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-white">{ch.title}</span>
                            {ch.dosage && <span className="text-slate-400 ml-1.5">{ch.dosage}</span>}
                            <div className="text-[11px] text-slate-300">{ch.summary}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleApplySyncChange(ch)}
                              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => handleIgnoreSyncChange(ch)}
                              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Ignore
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Primary Sub-view & Mode Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSubView("organizer")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      subView === "organizer"
                        ? "bg-purple-600 border-purple-400 text-white"
                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    Organizer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubView("grid")
                      setEditMode(true)
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      subView === "grid"
                        ? "bg-purple-600 border-purple-400 text-white"
                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                    <span>Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubView("setup")
                      setEditMode(true)
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      subView === "setup"
                        ? "bg-purple-600 border-purple-400 text-white"
                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Pill Setup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubView("guide")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Fill Guide</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* View vs Edit toggle on Organizer */}
                  {subView === "organizer" && (
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-black/30 border border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setEditMode(false)
                          setSelectedTrayMedId(null)
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                          !editMode ? "bg-sky-600 text-white" : "text-slate-300 hover:text-white"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditMode(true)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                          editMode ? "bg-purple-600 text-white" : "text-slate-300 hover:text-white"
                        }`}
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                    </div>
                  )}

                  {/* Undo / Redo buttons */}
                  <button
                    type="button"
                    disabled={undoStack.length === 0}
                    onClick={handleUndo}
                    title="Undo (Ctrl+Z)"
                    className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 text-slate-200 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={redoStack.length === 0}
                    onClick={handleRedo}
                    title="Redo (Ctrl+Y)"
                    className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 text-slate-200 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowBulkPanel((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      showBulkPanel
                        ? "bg-purple-600/30 border-purple-400 text-purple-100"
                        : "bg-white/5 hover:bg-white/10 border-white/10 text-slate-200"
                    }`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Bulk</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleOpenLayoutsPanel()}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      showLayoutsPanel
                        ? "bg-purple-600/30 border-purple-400 text-purple-100"
                        : "bg-white/5 hover:bg-white/10 border-white/10 text-slate-200"
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>Layouts</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSettingsDrawer((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      showSettingsDrawer
                        ? "bg-purple-600/30 border-purple-400 text-purple-100"
                        : "bg-white/5 hover:bg-white/10 border-white/10 text-slate-200"
                    }`}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    <span>Options</span>
                  </button>
                </div>
              </div>

              {/* Options Drawer: Include Afternoon (top), Phone Layout, Row Order, Replay Animation, Interaction Warnings */}
              {showSettingsDrawer && (
                <div className="p-3.5 rounded-xl bg-[#181c2a] border border-white/15 space-y-3 text-xs">
                  {/* Top prominent toggle: Include Afternoon */}
                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-100 cursor-pointer select-none">
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={includeAfternoon}
                        onChange={(e) => void handleToggleAfternoon(e.target.checked)}
                        className="h-4 w-4 rounded border-amber-400 text-amber-500 cursor-pointer"
                      />
                      <span>
                        <strong>Include Afternoon (yellow middle row)</strong>
                        <span className="block text-[11px] text-amber-200/80">
                          Shows Top: Morning / Middle: Afternoon / Bottom: Night
                        </span>
                      </span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 border border-amber-300/40 text-amber-100">
                      {includeAfternoon ? "ON" : "OFF"}
                    </span>
                  </label>

                  {afternoonHiddenNotice && (
                    <div
                      role="status"
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-950/60 border border-amber-400/40 text-amber-100 text-[11px]"
                    >
                      <span>{afternoonHiddenNotice}</span>
                      <button
                        type="button"
                        onClick={() => setAfternoonHiddenNotice(null)}
                        aria-label="Dismiss afternoon notice"
                        className="p-0.5 rounded hover:bg-white/10 text-amber-200 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/10">
                      <span className="font-semibold text-slate-200">Pill box layout:</span>
                      <select
                        aria-label="Pill box layout"
                        value={phoneLayout}
                        onChange={(e) =>
                          handleChangePhoneLayout(e.target.value as "portrait" | "landscape")
                        }
                        className="px-2 py-1 rounded bg-[#232736] border border-white/15 text-xs text-white"
                      >
                        <option value="portrait">Portrait (default)</option>
                        <option value="landscape">Landscape</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/10">
                      <span className="font-semibold text-slate-200">Row order:</span>
                      <select
                        aria-label="Row order"
                        value={rowOrder}
                        onChange={(e) => void handleChangeRowOrder(e.target.value as PillBoxRowOrder)}
                        className="px-2 py-1 rounded bg-[#232736] border border-white/15 text-xs text-white"
                      >
                        <option value="morning_first">Morning first (default)</option>
                        <option value="night_first">Night first</option>
                      </select>
                    </div>

                    <label className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/10 text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showInteractionWarnings}
                        onChange={(e) => void handleToggleInteractionWarnings(e.target.checked)}
                        className="h-4 w-4 rounded border-gray-500 text-amber-500 cursor-pointer"
                      />
                      <span>Door interaction warnings</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setSubView("organizer")
                        setReplaySignal((n) => n + 1)
                      }}
                      title="Open and close a sample lid to test animations on your device"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/40 text-purple-100 font-bold cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Replay animation</span>
                    </button>
                  </div>

                  <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/10 text-slate-200 cursor-pointer select-none">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={syncViewPrefs}
                        onChange={(e) => void handleToggleSyncViewPrefs(e.target.checked)}
                        className="h-4 w-4 rounded border-gray-500 text-sky-500 cursor-pointer"
                      />
                      <span>
                        <strong>Sync my view preferences across devices</strong>
                        <span className="block text-[10px] text-slate-400">
                          Syncs Grid/Organizer view and recently used meds (Portrait/Landscape &amp; reduced-motion stay per-device)
                        </span>
                      </span>
                    </span>
                    <span className="text-[10px] font-bold text-slate-300">
                      {syncViewPrefs ? "ON" : "OFF"}
                    </span>
                  </label>
                </div>
              )}

              {/* Bulk Actions Panel */}
              {showBulkPanel && (
                <div className="p-3.5 rounded-xl bg-[#181c2a] border border-purple-500/35 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-purple-200">Bulk Actions (changes draft until you click Save)</span>
                    <button
                      type="button"
                      onClick={() => setShowBulkPanel(false)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                    {/* Copy Day */}
                    <div className="p-2.5 rounded-lg bg-black/25 border border-white/10 space-y-2">
                      <div className="font-bold text-slate-200">Copy day to other days</div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">From:</span>
                        <select
                          value={bulkFromDay}
                          onChange={(e) => setBulkFromDay(Number(e.target.value) as DayOfWeek)}
                          className="px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                        >
                          {PILLBOX_DAYS.map((d) => (
                            <option key={`bfd-${d.index}`} value={d.index}>
                              {d.full}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {PILLBOX_DAYS.map((d) => {
                          const on = bulkTargetDays.includes(d.index)
                          return (
                            <button
                              key={`btd-${d.index}`}
                              type="button"
                              disabled={d.index === bulkFromDay}
                              onClick={() =>
                                setBulkTargetDays((prev) =>
                                  prev.includes(d.index)
                                    ? prev.filter((x) => x !== d.index)
                                    : [...prev, d.index]
                                )
                              }
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border disabled:opacity-30 cursor-pointer ${
                                on
                                  ? "bg-emerald-600 border-emerald-400 text-white"
                                  : "bg-white/5 border-white/10 text-slate-300"
                              }`}
                            >
                              {d.short}
                            </button>
                          )
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirm(`Copy ${PILLBOX_DAYS[bulkFromDay].full} to selected days?`)) return
                          applyDraftChange((prev) => copyDaySlots(prev, bulkFromDay, bulkTargetDays))
                          toast.info("Copied day in draft.")
                        }}
                        className="w-full py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer"
                      >
                        Copy Day
                      </button>
                    </div>

                    {/* Copy slot to all days */}
                    <div className="p-2.5 rounded-lg bg-black/25 border border-white/10 space-y-2">
                      <div className="font-bold text-slate-200">Copy one slot to all 7 days</div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={bulkFromDay}
                          onChange={(e) => setBulkFromDay(Number(e.target.value) as DayOfWeek)}
                          className="flex-1 px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                        >
                          {PILLBOX_DAYS.map((d) => (
                            <option key={`bfs-${d.index}`} value={d.index}>
                              {d.short}
                            </option>
                          ))}
                        </select>
                        <select
                          value={bulkCopySlot}
                          onChange={(e) => setBulkCopySlot(e.target.value as PillBoxTimeSlot)}
                          className="flex-1 px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                        >
                          {orderedSlots.map((s) => (
                            <option key={`bcs-${s}`} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !confirm(
                              `Copy ${PILLBOX_DAYS[bulkFromDay].full} ${bulkCopySlot} to all 7 days' ${bulkCopySlot} slots?`
                            )
                          )
                            return
                          applyDraftChange((prev) =>
                            copyDoorSlotToAllDays(prev, bulkFromDay, bulkCopySlot)
                          )
                          toast.info(`Copied ${bulkCopySlot} slot across all days in draft.`)
                        }}
                        className="w-full py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                      >
                        Copy Slot to All Days
                      </button>
                    </div>

                    {/* Clear day / Clear slot / Clear week */}
                    <div className="p-2.5 rounded-lg bg-black/25 border border-white/10 space-y-2">
                      <div className="font-bold text-rose-200">Clear compartments</div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={bulkClearDay}
                          onChange={(e) => setBulkClearDay(Number(e.target.value) as DayOfWeek)}
                          className="flex-1 px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                        >
                          {PILLBOX_DAYS.map((d) => (
                            <option key={`bcd-${d.index}`} value={d.index}>
                              {d.full}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirm(`Clear all slots on ${PILLBOX_DAYS[bulkClearDay].full}?`)) return
                            applyDraftChange((prev) =>
                              prev.filter((s) => s.day_of_week !== bulkClearDay)
                            )
                          }}
                          className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-semibold cursor-pointer"
                        >
                          Clear day
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={bulkClearSlot}
                          onChange={(e) => setBulkClearSlot(e.target.value as PillBoxTimeSlot)}
                          className="flex-1 px-2 py-1 rounded bg-[#232736] border border-white/15 text-white"
                        >
                          {orderedSlots.map((s) => (
                            <option key={`bclr-${s}`} value={s}>
                              {s} row
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirm(`Clear the entire ${bulkClearSlot} row across all days?`)) return
                            applyDraftChange((prev) =>
                              prev.filter((s) => s.time_slot !== bulkClearSlot)
                            )
                          }}
                          className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-semibold cursor-pointer"
                        >
                          Clear slot
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirm("Clear the ENTIRE weekly pill box? You can Undo before saving.")) return
                          applyDraftChange(() => [])
                        }}
                        className="w-full py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/50 border border-rose-400/40 text-rose-100 font-bold cursor-pointer"
                      >
                        Clear Entire Week
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Layout Snapshots Panel */}
              {showLayoutsPanel && (
                <div className="p-3.5 rounded-xl bg-[#181c2a] border border-purple-500/35 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-purple-200">Saved Layout Snapshots</span>
                    <button
                      type="button"
                      onClick={() => setShowLayoutsPanel(false)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  {layoutsMissingTable ? (
                    <p className="text-amber-200">
                      Run <code className="px-1 rounded bg-black/40">supabase/migrations/20261214_pillbox_v2.sql</code> in Supabase SQL Editor to enable saved layout snapshots.
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={newLayoutName}
                          onChange={(e) => setNewLayoutName(e.target.value)}
                          placeholder="Layout name (e.g., Travel week, Winter routine)"
                          className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-white"
                        />
                        <input
                          type="date"
                          value={newLayoutDate}
                          onChange={(e) => setNewLayoutDate(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-white"
                        />
                        <button
                          type="button"
                          disabled={savingLayoutSnap}
                          onClick={() => void handleCreateLayoutSnapshot()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 font-bold text-white cursor-pointer"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>{savingLayoutSnap ? "Saving..." : "Save this layout"}</span>
                        </button>
                      </div>

                      {layoutsLoading ? (
                        <div className="py-3 text-slate-400 flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" /> Loading saved layouts...
                        </div>
                      ) : layouts.length === 0 ? (
                        <p className="text-slate-400">No saved layouts yet.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                          {layouts.map((snap) => (
                            <div
                              key={snap.id}
                              className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-black/30 border border-white/10"
                            >
                              <div>
                                <span className="font-bold text-white">{snap.name}</span>
                                <span className="text-slate-400 ml-2">{snap.saved_date}</span>
                                <span className="text-slate-500 ml-2">
                                  ({snap.slots_json.length} slots)
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleRestoreLayoutSnapshot(snap)}
                                  className="px-2.5 py-1 rounded bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 font-semibold cursor-pointer"
                                >
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteLayoutSnapshot(snap)}
                                  className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 cursor-pointer"
                                  aria-label={`Delete layout ${snap.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Empty library state (only when user truly has 0 medications in total) */}
              {allMedRecords.length === 0 ? (
                <div className="text-center py-14 px-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] space-y-3">
                  <Pill className="h-9 w-9 text-purple-400 mx-auto" />
                  <div className="text-base font-bold text-white">No medications yet</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Add your medications first, then place them into your weekly pill organizer.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenAddMed()
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-4 w-4" /> Add Medication
                  </button>
                </div>
              ) : subView === "organizer" ? (
                <>
                  {/* Edit Mode Medication Tray (Drag onto door OR tap-select then tap-place) */}
                  {editMode && (
                    <div className="p-3 rounded-xl bg-[#171b29] border border-purple-500/35 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-purple-200">
                          Medication Tray — drag any med onto a door, or tap to select then tap a door
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={copyDragMode}
                              onChange={(e) => setCopyDragMode(e.target.checked)}
                              className="h-3.5 w-3.5 rounded border-gray-500 text-purple-500 cursor-pointer"
                            />
                            <span>Copy on drag (or hold Ctrl/Alt)</span>
                          </label>
                          <div className="relative">
                            <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={traySearch}
                              onChange={(e) => setTraySearch(e.target.value)}
                              placeholder="Filter tray..."
                              className="pl-7 pr-2.5 py-1 rounded-lg bg-[#232736] border border-white/15 text-xs text-white w-44"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                        {trayFilteredMeds.map((med) => {
                          const selected = selectedTrayMedId === med.id
                          return (
                            <button
                              key={`tray-${med.id}`}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData(
                                  "application/json",
                                  JSON.stringify({ medId: med.id })
                                )
                                e.dataTransfer.effectAllowed = "copy"
                              }}
                              onClick={() =>
                                setSelectedTrayMedId((prev) => (prev === med.id ? null : med.id))
                              }
                              title={`Drag onto a door or tap to select (${med.name}${med.strength ? ` ${med.strength}` : ""})`}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-grab active:cursor-grabbing ${
                                selected
                                  ? "bg-purple-600 border-purple-300 text-white shadow"
                                  : "bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-200"
                              }`}
                            >
                              <PillSvg
                                shape={med.shape}
                                primaryColor={med.primaryColor}
                                secondaryColor={med.secondaryColor}
                                size={18}
                              />
                              <span className="font-semibold truncate max-w-[130px]">{med.name}</span>
                              {med.strength && (
                                <span className="text-[10px] opacity-75">{med.strength}</span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <PillBoxOrganizer
                    includeAfternoon={includeAfternoon}
                    rowOrder={rowOrder}
                    editMode={editMode}
                    highlightDoorParam={highlightDoorParam}
                    compartmentMap={compartmentMap}
                    takenMap={takenMap}
                    onToggleTaken={handleToggleTaken}
                    enableRealDoseActions={Boolean(updateItem)}
                    doseStateMap={doseStateMap}
                    busyDoseKeys={busyDoseKeys}
                    onTakeMedInSlot={(medId, day, slot) => void handleTakeMedInSlot(medId, day, slot)}
                    onSkipMedInSlot={(medId, day, slot) => void handleSkipMedInSlot(medId, day, slot)}
                    onUndoMedInSlot={(medId, day, slot) => void handleUndoMedInSlot(medId, day, slot)}
                    onTakeAllInSlot={(day, slot) => void handleTakeAllInSlot(day, slot)}
                    phoneLayout={phoneLayout}
                    onChangePhoneLayout={handleChangePhoneLayout}
                    replaySignal={replaySignal}
                    doorWarnings={doorWarnings}
                    allAddableMeds={allAddableMeds}
                    recentMedIds={recentMedIds}
                    selectedTrayMedId={selectedTrayMedId}
                    copyDragMode={copyDragMode}
                    onTapPlaceSelectedMed={handleTapPlaceSelectedMed}
                    onDropMedOnDoor={handleDropMedOnDoor}
                    onStepQuantity={(medId, day, slot, nextQty) =>
                      updateMedSlotQty(medId, slot, nextQty, day)
                    }
                    onRemoveFromDoor={handleRemoveFromDoor}
                    onMovePill={(medId, fromDay, fromSlot, toDay, toSlot) =>
                      applyDraftChange((prev) =>
                        movePillBetweenDoors(prev, medId, fromDay, fromSlot, toDay, toSlot, false)
                      )
                    }
                    onCopyPillToTargets={handleCopyPillToTargets}
                    onAddPillToDoor={handleAddPillToDoor}
                    onClearDoor={handleClearDoor}
                    onEditCompartment={() => setEditMode(true)}
                    onClickSetDesign={(medId) => {
                      const med = medById.get(medId)
                      if (med) {
                        onClose()
                        onOpenEditMed(med)
                      }
                    }}
                  />
                </>
              ) : (
                /* SHARED FILTER BAR FOR GRID & PILL SETUP */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.03] border border-white/10 rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                      <div className="relative flex-1 min-w-[170px] max-w-xs">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search medications..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>

                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs text-white"
                        aria-label="Filter medications by category"
                      >
                        <option value="ALL">All Categories</option>
                        {allCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as any)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#232736] border border-white/15 text-xs text-white"
                        aria-label="Filter medications by status"
                      >
                        <option value="ALL">All Statuses</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="as_needed">As Needed</option>
                        <option value="otc_supplements">OTC &amp; Supplements</option>
                        <option value="short_term">Short-Term</option>
                        <option value="in_box">In Pill Box</option>
                        <option value="not_placed">Not Placed</option>
                      </select>

                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={showEndedArchived}
                          onChange={(e) => setShowEndedArchived(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-gray-500 text-purple-500 cursor-pointer"
                        />
                        <span>Show ended / archived</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/35 text-xs text-amber-100 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeAfternoon}
                          onChange={(e) => void handleToggleAfternoon(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-amber-400 text-amber-500 cursor-pointer"
                        />
                        <span>Include Afternoon</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {subView === "setup" && (
                        <button
                          type="button"
                          onClick={() =>
                            setAutoFillPreview(autoFillFromSchedules(activeMeds, includeAfternoon))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Auto-fill from schedules</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!dirty || saving}
                        onClick={() => void handleSaveLayout()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>{saving ? "Saving..." : "Save Layout"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Auto-fill Preview */}
                  {subView === "setup" && autoFillPreview && (
                    <div className="p-4 rounded-xl bg-sky-950/35 border border-sky-400/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-sky-100">
                          Auto-fill Preview ({autoFillPreview.placedMedIds.length} placed,{" "}
                          {autoFillPreview.notPlaced.length} not placed)
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAutoFillPreview(null)}
                            className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              applyDraftChange(() => autoFillPreview.slots)
                              setAutoFillPreview(null)
                              toast.info("Auto-fill applied to draft. Review or edit, then click Save.")
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Apply Preview to Draft
                          </button>
                        </div>
                      </div>
                      {autoFillPreview.notPlaced.length > 0 && (
                        <div className="rounded-lg bg-black/30 border border-white/10 p-3 space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            Not placed: needs manual setup
                          </div>
                          <ul className="space-y-1 text-xs text-slate-200">
                            {autoFillPreview.notPlaced.map((np) => (
                              <li key={np.medicationId} className="flex flex-wrap gap-1.5">
                                <strong className="text-white">
                                  {np.name}
                                  {np.strength ? ` (${np.strength})` : ""}:
                                </strong>
                                <span className="text-slate-300">{np.reason}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {subView === "grid" ? (
                    <PillBoxGridEditor
                      meds={setupFilteredMeds}
                      draftSlots={draftSlots}
                      includeAfternoon={includeAfternoon}
                      rowOrder={rowOrder}
                      onToggleCell={toggleDraftSlot}
                      onSetRowDays={applyPresetDays}
                      onClearRow={(medId) =>
                        applyDraftChange((prev) => prev.filter((s) => s.medication_id !== medId))
                      }
                    />
                  ) : groupedSetupMeds.length === 0 ? (
                    <div className="text-center py-10 text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
                      No medications match your search or filters.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {groupedSetupMeds.map((group) => (
                        <div key={group.key} className="space-y-2.5">
                          <div className="flex items-center gap-2">
                            <h3 className="text-xs font-black uppercase tracking-wider text-purple-300">
                              {group.label}
                            </h3>
                            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
                              {group.items.length}
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {group.items.map((med) => {
                              const medId = String(med.id)
                              const isActive = isMedActiveForPillBox(med)
                              const isEnded = isMedEndedForPillBox(med)
                              const isArchived = isMedArchivedForPillBox(med)
                              const isAsNeeded = isMedAsNeededForPillBox(med)
                              const visual = getPillVisualFromMed(med)
                              const medDraftSlots = draftSlots.filter(
                                (s) => s.medication_id === medId
                              )
                              const mismatchWarning = getScheduleMismatchWarning(med, medDraftSlots)
                              const dupNameCount =
                                sameNameCounts.get(String(med.title || "").trim().toLowerCase()) || 1

                              return (
                                <div
                                  key={medId}
                                  className={`rounded-xl border p-3.5 space-y-3 ${
                                    isActive
                                      ? "bg-white/[0.03] border-white/10"
                                      : "bg-slate-900/50 border-slate-700/60 opacity-80"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <PillSvg
                                        shape={visual.shape}
                                        primaryColor={visual.primaryColor}
                                        secondaryColor={visual.secondaryColor}
                                        imprint={visual.imprint}
                                        size={30}
                                        showImprint
                                      />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span
                                            className="text-sm font-bold text-white truncate max-w-[260px]"
                                            title={med.title}
                                          >
                                            {med.title}
                                          </span>
                                          {med.item_metadata?.dosage && (
                                            <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
                                              {med.item_metadata.dosage}
                                            </span>
                                          )}
                                          {isActive && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-200">
                                              Active
                                            </span>
                                          )}
                                          {isAsNeeded && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-sky-200">
                                              As needed
                                            </span>
                                          )}
                                          {isEnded && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/30 text-amber-200">
                                              Ended
                                            </span>
                                          )}
                                          {isArchived && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">
                                              <Archive className="h-2.5 w-2.5" /> Archived
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                                          <span>{getMedCategory(med)}</span>
                                          <span>
                                            • {med.item_metadata?.frequency || "No frequency set"}
                                          </span>
                                          {dupNameCount > 1 && (
                                            <span className="text-purple-300">
                                              • Rx: {med.item_metadata?.prescribedBy || "No prescriber"}
                                              {med.item_metadata?.startDate
                                                ? ` • Start ${med.item_metadata.startDate}`
                                                : ""}
                                            </span>
                                          )}
                                          {visual.needsDesignHint && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onClose()
                                                onOpenEditMed(med)
                                              }}
                                              className="text-amber-300 hover:text-amber-200 underline cursor-pointer"
                                            >
                                              set shape/color
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <span
                                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                        medDraftSlots.length > 0
                                          ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                                          : "bg-white/5 border-white/10 text-slate-400"
                                      }`}
                                    >
                                      {medDraftSlots.length > 0
                                        ? `In box: ${medDraftSlots.length} ${
                                            medDraftSlots.length === 1 ? "slot" : "slots"
                                          }`
                                        : "Not placed"}
                                    </span>
                                  </div>

                                  {mismatchWarning && (
                                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200">
                                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                      <span>{mismatchWarning}</span>
                                    </div>
                                  )}

                                  <div className="space-y-2">
                                    {orderedSlots.map((slot) => {
                                      const slotRows = medDraftSlots.filter(
                                        (s) => s.time_slot === slot
                                      )
                                      const currentQty =
                                        slotRows[0]?.quantity ||
                                        String(Number(med.item_metadata?.pillsPerDose) || 1)
                                      return (
                                        <div
                                          key={`${medId}-${slot}`}
                                          className="flex flex-wrap items-center gap-1.5 text-xs"
                                        >
                                          <span
                                            className={`w-20 shrink-0 font-bold uppercase text-[10px] px-2 py-1 rounded text-center ${
                                              slot === "morning"
                                                ? "bg-sky-500/20 text-sky-200 border border-sky-400/30"
                                                : slot === "afternoon"
                                                  ? "bg-amber-400/20 text-amber-200 border border-amber-400/30"
                                                  : "bg-purple-500/20 text-purple-200 border border-purple-400/30"
                                            }`}
                                          >
                                            {slot}
                                          </span>

                                          {PILLBOX_DAYS.map((day) => {
                                            const on = hasDraftSlot(medId, day.index, slot)
                                            return (
                                              <button
                                                key={`${medId}-${slot}-${day.index}`}
                                                type="button"
                                                onClick={() => toggleDraftSlot(med, day.index, slot)}
                                                className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                                                  on
                                                    ? "bg-emerald-600 border-emerald-400 text-white"
                                                    : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                                                }`}
                                              >
                                                {day.short}
                                              </button>
                                            )
                                          })}

                                          <button
                                            type="button"
                                            onClick={() =>
                                              applyPresetDays(med, [0, 1, 2, 3, 4, 5, 6], [slot])
                                            }
                                            className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                                          >
                                            Every day
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              applyPresetDays(med, [1, 2, 3, 4, 5], [slot])
                                            }
                                            className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                                          >
                                            Weekdays
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => applyPresetDays(med, [0, 6], [slot])}
                                            className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 cursor-pointer"
                                          >
                                            Weekends
                                          </button>

                                          {slotRows.length > 0 && (
                                            <label className="inline-flex items-center gap-1 ml-auto text-[11px] text-slate-300">
                                              <span>Qty:</span>
                                              <select
                                                value={currentQty}
                                                onChange={(e) =>
                                                  updateMedSlotQty(medId, slot, e.target.value)
                                                }
                                                className="px-2 py-1 rounded bg-[#232736] border border-white/15 text-xs text-white"
                                              >
                                                {QUANTITY_PRESETS.map((q) => (
                                                  <option key={q} value={q}>
                                                    {q}
                                                  </option>
                                                ))}
                                              </select>
                                            </label>
                                          )}
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* One-time local-to-cloud upload prompt (below pill box so 0px shift) */}
          {activeTab === "mine" && localMigrationPlan && (
            <div className="mt-3 p-3 rounded-xl bg-sky-950/50 border border-sky-400/40 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-100">
              <div>
                <div className="font-bold">Upload this device&apos;s pill box data to your account?</div>
                <div className="text-[11px] text-sky-200/80">
                  Found: {localMigrationPlan.summaryItems.join(", ")}. Newer cloud data is never overwritten.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleUploadLegacyLocalData()}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                >
                  Upload &amp; Merge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (userId) markLocalPillBoxMigrated(userId)
                    setLocalMigrationPlan(null)
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  Not now
                </button>
              </div>
            </div>
          )}

          {/* Remote conflict prompt when mid-edit (never wipes unsaved draft silently) */}
          {activeTab === "mine" && remoteConflictData && (
            <div className="mt-3 p-3 rounded-xl bg-amber-950/60 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
              <span>
                Updated from another device while you have unsaved edits. Replace your draft with the latest cloud version?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    applyRemotePillBoxData(remoteConflictData)
                    toast.info("Loaded latest changes from another device")
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                >
                  Load cloud changes
                </button>
                <button
                  type="button"
                  onClick={() => setRemoteConflictData(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  Keep my draft
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Sync Status Bar (outside fixed pill box so nothing shifts) */}
        {!isLocked && activeTab === "mine" && (
          <div className="px-4 sm:px-6 py-2 border-t border-white/10 bg-[#141724] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span>
                {lastSyncedAt ? `Synced ${formatSyncClockTime(lastSyncedAt)}` : "Not synced yet"}
              </span>
              {doseSavedVisible && pendingDoseCount === 0 && (
                <span
                  data-pillbox-dose-saved="true"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold"
                >
                  <Check className="h-3 w-3" />
                  <span>Saved</span>
                </span>
              )}
              {pendingDoseCount > 0 && (
                <span
                  data-pillbox-dose-unsynced="true"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 font-semibold"
                >
                  <span>Not synced</span>
                  <button
                    type="button"
                    onClick={() => void syncTodayDoses({ showRemoteNotice: true })}
                    className="px-1.5 py-0.5 rounded bg-amber-500/30 hover:bg-amber-500/45 text-amber-50 font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </span>
              )}
              {pendingOfflineCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-semibold">
                  Saved on this device; will sync when online
                </span>
              )}
              {saveErrorMsg && (
                <span className="inline-flex items-center gap-1.5 text-rose-300 font-semibold">
                  <span>{saveErrorMsg}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSaveErrorMsg(null)
                      if (dirty) void handleSaveLayout()
                      else void loadMyPillBox(true, { incremental: true, isBackgroundRefresh: true })
                    }}
                    className="px-2 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => {
                void syncTodayDoses({ showRemoteNotice: true })
                void loadMyPillBox(true, { incremental: true, isBackgroundRefresh: true })
              }}
              title="Check Supabase for updates from your other devices"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-45 border border-white/10 text-slate-200 font-semibold cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </button>
          </div>
        )}
        {pendingLinkedTake && (
          <div
            className="fixed inset-0 z-[170] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={() => setPendingLinkedTake(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Linked alternative medication warning"
              className="w-full max-w-md rounded-2xl bg-[#1a1c26] border-2 border-amber-400/70 p-5 shadow-2xl text-white space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-6 w-6 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-amber-200">
                    Linked Alternative Warning
                  </h3>
                  <p className="text-sm text-gray-200 leading-relaxed">
                    {pendingLinkedTake.conflict.message}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setPendingLinkedTake(null)}
                  className="h-9 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const p = pendingLinkedTake
                    setPendingLinkedTake(null)
                    await handleTakeMedInSlot(p.medId, p.day, p.slot, true)
                  }}
                  className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950 cursor-pointer"
                >
                  Take anyway
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  )

  if (isPageMode) return innerContent

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleRequestClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Weekly Pill Box View"
    >
      {innerContent}
    </div>
  )
}
