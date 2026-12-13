"use client"

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react"
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Layers,
  ListChecks,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Undo2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import {
  type ItemReuseWorkflow,
  type PasswordRuleConfig,
  applyPasswordRule,
  appendPasswordChangeNote,
  appendPasswordRestoreNote,
  extractSiteCode,
  formatLocalDateTime,
  generateUniqueRandomPassword,
  mergeReuseWorkflowMetadata,
  normalizeSafeExternalUrl,
  readItemReuseWorkflow,
} from "@/lib/reused-passwords"

export interface ScannedVaultItemForReuse {
  id: string
  title: string
  website: string
  username: string
  category: string
  isArchived: boolean
  updatedAt: string | null
  currentPassword: string
  notes?: string | null
  item_metadata?: any
  _detailsHydrated?: boolean
  workflow: ItemReuseWorkflow
}

interface ReusedGroup {
  groupKey: string
  groupNumber: number
  sharedPassword: string
  items: ScannedVaultItemForReuse[]
}

interface ConfirmActionState {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => Promise<void>
}

interface ReusedPasswordsTabProps {
  hasScanned: boolean
  isScanning: boolean
  onRunScan: () => void
  scannedItems: ScannedVaultItemForReuse[]
  excludeArchived: boolean
  onHydrateItemDetails: (ids: string[]) => Promise<Record<string, ScannedVaultItemForReuse>>
  onPersistRowUpdates: (
    updates: Array<{
      id: string
      password?: string
      notes?: string | null
      item_metadata: Record<string, any>
    }>
  ) => Promise<void>
  onOpenInVault: (id: string) => void
}

const DEFAULT_RULE: PasswordRuleConfig = {
  prefix: "",
  suffix: "_{site}{n}",
  insertText: "",
  insertAfter: 0,
}

export default function ReusedPasswordsTab({
  hasScanned,
  isScanning,
  onRunScan,
  scannedItems,
  excludeArchived,
  onHydrateItemDetails,
  onPersistRowUpdates,
  onOpenInVault,
}: ReusedPasswordsTabProps) {
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "not_started" | "ready" | "changed">("all")
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})
  const [selectedByGroup, setSelectedByGroup] = useState<Record<string, string[]>>({})
  const [rulesByGroup, setRulesByGroup] = useState<Record<string, PasswordRuleConfig>>({})
  const [randomOverridesByItem, setRandomOverridesByItem] = useState<Record<string, string>>({})
  const [randomLengthByItem, setRandomLengthByItem] = useState<Record<string, number>>({})
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({})
  const [expandedHistories, setExpandedHistories] = useState<Record<string, boolean>>({})
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [activeQueueBatchId, setActiveQueueBatchId] = useState<string | null>(null)
  const [activeQueueItemId, setActiveQueueItemId] = useState<string | null>(null)
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null)

  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current)
    }
  }, [])

  const copySecretSafe = useCallback(async (secret: string, label: string) => {
    if (!secret) {
      toast.error(`No ${label.toLowerCase()} to copy`)
      return
    }
    try {
      await navigator.clipboard.writeText(secret)
      toast.success(`${label} copied (clipboard clears in 30s)`)
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current)
      clipboardTimerRef.current = setTimeout(async () => {
        try {
          const cur = await navigator.clipboard.readText().catch(() => "")
          if (cur === secret) {
            await navigator.clipboard.writeText("")
          }
        } catch {}
      }, 30_000)
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()} to clipboard`)
    }
  }, [])

  const toggleReveal = useCallback((key: string) => {
    setRevealedSecrets((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  const scopedItems = useMemo(() => {
    return excludeArchived ? scannedItems.filter((it) => !it.isArchived) : scannedItems
  }, [scannedItems, excludeArchived])

  // Group all items that currently share the exact same non-empty password
  const reusedGroups = useMemo<ReusedGroup[]>(() => {
    const byPassword = new Map<string, ScannedVaultItemForReuse[]>()
    for (const item of scopedItems) {
      if (!item.currentPassword || item.currentPassword.trim().length === 0) continue
      const existing = byPassword.get(item.currentPassword)
      if (existing) existing.push(item)
      else byPassword.set(item.currentPassword, [item])
    }

    const groups: Array<{ sharedPassword: string; items: ScannedVaultItemForReuse[] }> = []
    for (const [pw, list] of byPassword.entries()) {
      if (list.length > 1) {
        const sortedList = [...list].sort((a, b) => a.title.localeCompare(b.title))
        groups.push({ sharedPassword: pw, items: sortedList })
      }
    }

    groups.sort((a, b) => b.items.length - a.items.length || (a.items[0]?.title || "").localeCompare(b.items[0]?.title || ""))

    return groups.map((g, idx) => ({
      groupKey: `reuse-group-${idx + 1}-${g.items.map((x) => x.id).slice(0, 2).join("_")}`,
      groupNumber: idx + 1,
      sharedPassword: g.sharedPassword,
      items: g.items,
    }))
  }, [scopedItems])

  // Track batches across all items (including items already changed whose password is no longer in the reuse group!)
  const batches = useMemo(() => {
    const map = new Map<
      string,
      {
        batchId: string
        createdAt: string
        items: ScannedVaultItemForReuse[]
        readyCount: number
        changedCount: number
      }
    >()

    for (const item of scopedItems) {
      const wf = item.workflow
      if (!wf.batchId) continue
      let entry = map.get(wf.batchId)
      if (!entry) {
        entry = {
          batchId: wf.batchId,
          createdAt: wf.batchCreatedAt || wf.restorePoint?.capturedAt || "",
          items: [],
          readyCount: 0,
          changedCount: 0,
        }
        map.set(wf.batchId, entry)
      }
      entry.items.push(item)
      if (wf.status === "ready") entry.readyCount++
      if (wf.status === "changed") entry.changedCount++
    }

    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [scopedItems])

  // Items that were changed via a batch (so user can still view/undo them even after leaving the reused group)
  const workflowTrackedChangedItems = useMemo(
    () =>
      scopedItems
        .filter((it) => it.workflow.status === "changed" || it.workflow.status === "ready")
        .sort((a, b) => (b.workflow.changedAt || "").localeCompare(a.workflow.changedAt || "")),
    [scopedItems]
  )

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return reusedGroups
      .map((g) => {
        const filteredItems = g.items.filter((it) => {
          if (statusFilter !== "all" && it.workflow.status !== statusFilter) return false
          if (q) {
            const hay = `${it.title} ${it.website} ${it.username} ${it.category}`.toLowerCase()
            if (!hay.includes(q)) return false
          }
          return true
        })
        if (filteredItems.length === 0) return null
        return { ...g, filteredItems }
      })
      .filter(Boolean) as Array<ReusedGroup & { filteredItems: ScannedVaultItemForReuse[] }>
  }, [reusedGroups, searchQuery, statusFilter])

  const getRuleForGroup = useCallback(
    (groupKey: string): PasswordRuleConfig => rulesByGroup[groupKey] || DEFAULT_RULE,
    [rulesByGroup]
  )

  const updateRuleForGroup = useCallback((groupKey: string, updater: (prev: PasswordRuleConfig) => PasswordRuleConfig) => {
    setRulesByGroup((prev) => ({
      ...prev,
      [groupKey]: updater(prev[groupKey] || DEFAULT_RULE),
    }))
  }, [])

  const getItemPreviewPassword = useCallback(
    (groupKey: string, item: ScannedVaultItemForReuse, itemNumber: number): string => {
      if (randomOverridesByItem[item.id]) return randomOverridesByItem[item.id]
      const rule = getRuleForGroup(groupKey)
      const siteCode = extractSiteCode(item.website, item.title)
      return applyPasswordRule(item.currentPassword, rule, siteCode, itemNumber)
    },
    [getRuleForGroup, randomOverridesByItem]
  )

  const activeBatch = useMemo(() => {
    if (!activeQueueBatchId) {
      return batches.find((b) => b.readyCount > 0) || null
    }
    return batches.find((b) => b.batchId === activeQueueBatchId) || null
  }, [batches, activeQueueBatchId])

  const activeQueueItems = useMemo(() => {
    if (!activeBatch) return []
    return activeBatch.items.filter((it) => it.workflow.status === "ready")
  }, [activeBatch])

  const currentQueueItem = useMemo(() => {
    if (activeQueueItems.length === 0) return null
    if (activeQueueItemId) {
      const found = activeQueueItems.find((it) => it.id === activeQueueItemId)
      if (found) return found
    }
    return activeQueueItems[0]
  }, [activeQueueItems, activeQueueItemId])

  const handleStageNewPasswords = async (group: ReusedGroup) => {
    const selectedIds = selectedByGroup[group.groupKey] || []
    if (selectedIds.length === 0) {
      toast.error("Select at least one item in this group first")
      return
    }

    const selectedSet = new Set(selectedIds)
    const targetItems = group.items
      .map((item, idx) => ({ item, itemNumber: idx + 1 }))
      .filter(({ item }) => selectedSet.has(item.id))

    const previewPairs = targetItems.map(({ item, itemNumber }) => ({
      item,
      newPassword: getItemPreviewPassword(group.groupKey, item, itemNumber),
    }))

    if (previewPairs.some((p) => !p.newPassword || p.newPassword.length < 4)) {
      toast.error("Every staged password must be at least 4 characters")
      return
    }

    setBusyAction(`stage:${group.groupKey}`)
    try {
      const hydrated = await onHydrateItemDetails(targetItems.map((t) => t.item.id))
      const nowIso = new Date().toISOString()
      const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

      const payload = previewPairs.map(({ item, newPassword }) => {
        const fresh = hydrated[item.id] || item
        const prevWf = readItemReuseWorkflow(fresh.item_metadata)
        const nextWf: ItemReuseWorkflow = {
          ...prevWf,
          status: "ready",
          pendingPassword: newPassword,
          batchId,
          batchCreatedAt: nowIso,
          restorePoint: {
            originalPassword: fresh.currentPassword || item.currentPassword,
            title: fresh.title,
            website: fresh.website,
            capturedAt: nowIso,
          },
          passwordHistory: prevWf.passwordHistory || [],
        }
        return {
          id: item.id,
          item_metadata: mergeReuseWorkflowMetadata(fresh.item_metadata, nextWf),
        }
      })

      await onPersistRowUpdates(payload)
      setActiveQueueBatchId(batchId)
      setActiveQueueItemId(targetItems[0]?.item.id || null)
      toast.success(`Staged ${payload.length} new password${payload.length === 1 ? "" : "s"} (Vault passwords unchanged until you confirm each site)`)
    } catch {
      toast.error("Could not stage passwords. Please try again.")
    } finally {
      setBusyAction(null)
    }
  }

  const handleConfirmChangedOnSite = async (item: ScannedVaultItemForReuse) => {
    const wf = item.workflow
    const pendingPw = wf.pendingPassword
    if (!pendingPw) {
      toast.error("No staged password ready for this item")
      return
    }

    setBusyAction(`confirm:${item.id}`)
    try {
      const hydrated = await onHydrateItemDetails([item.id])
      const fresh = hydrated[item.id] || item
      const oldPw = fresh.currentPassword || item.currentPassword
      const prevWf = readItemReuseWorkflow(fresh.item_metadata)
      const nowDate = new Date()
      const nowIso = nowDate.toISOString()

      const nextHistory = [
        {
          password: oldPw,
          changedAt: nowIso,
          batchId: prevWf.batchId,
        },
        ...(prevWf.passwordHistory || []),
      ]

      const nextWf: ItemReuseWorkflow = {
        ...prevWf,
        status: "changed",
        pendingPassword: undefined,
        changedAt: nowIso,
        restorePoint: prevWf.restorePoint || {
          originalPassword: oldPw,
          title: fresh.title,
          website: fresh.website,
          capturedAt: nowIso,
        },
        passwordHistory: nextHistory,
      }

      const nextNotes = appendPasswordChangeNote(fresh.notes, oldPw, pendingPw, nowDate)
      const nextMeta = mergeReuseWorkflowMetadata(fresh.item_metadata, nextWf)

      await onPersistRowUpdates([
        {
          id: item.id,
          password: pendingPw,
          notes: nextNotes,
          item_metadata: nextMeta,
        },
      ])

      const remainingReady = activeQueueItems.filter((q) => q.id !== item.id)
      setActiveQueueItemId(remainingReady[0]?.id || null)
      toast.success(`Saved updated password and note for ${fresh.title}`)
    } catch {
      toast.error(`Failed to update password for ${item.title}`)
    } finally {
      setBusyAction(null)
    }
  }

  const handleSkipForNow = async (item: ScannedVaultItemForReuse) => {
    setBusyAction(`skip:${item.id}`)
    try {
      const hydrated = await onHydrateItemDetails([item.id])
      const fresh = hydrated[item.id] || item
      const prevWf = readItemReuseWorkflow(fresh.item_metadata)
      const nextWf: ItemReuseWorkflow = {
        ...prevWf,
        status: "not_started",
        pendingPassword: undefined,
      }

      await onPersistRowUpdates([
        {
          id: item.id,
          item_metadata: mergeReuseWorkflowMetadata(fresh.item_metadata, nextWf),
        },
      ])

      const remainingReady = activeQueueItems.filter((q) => q.id !== item.id)
      setActiveQueueItemId(remainingReady[0]?.id || null)
      toast.info(`Skipped ${fresh.title} — kept existing Vault password`)
    } catch {
      toast.error("Could not skip item")
    } finally {
      setBusyAction(null)
    }
  }

  const performRestorePassword = async (
    item: ScannedVaultItemForReuse,
    targetPassword: string,
    modeLabel: string
  ) => {
    setBusyAction(`restore:${item.id}`)
    try {
      const hydrated = await onHydrateItemDetails([item.id])
      const fresh = hydrated[item.id] || item
      const removedPw = fresh.currentPassword || item.currentPassword
      const prevWf = readItemReuseWorkflow(fresh.item_metadata)
      const nowDate = new Date()
      const nowIso = nowDate.toISOString()

      const nextHistory = [
        ...(removedPw !== targetPassword
          ? [{ password: removedPw, changedAt: nowIso, restoredFrom: true, batchId: prevWf.batchId }]
          : []),
        ...(prevWf.passwordHistory || []),
      ]

      const nextWf: ItemReuseWorkflow = {
        ...prevWf,
        status: "not_started",
        pendingPassword: undefined,
        changedAt: undefined,
        passwordHistory: nextHistory,
      }

      const nextNotes =
        removedPw !== targetPassword
          ? appendPasswordRestoreNote(fresh.notes, removedPw, targetPassword, nowDate)
          : fresh.notes ?? null

      await onPersistRowUpdates([
        {
          id: item.id,
          password: targetPassword,
          notes: nextNotes,
          item_metadata: mergeReuseWorkflowMetadata(fresh.item_metadata, nextWf),
        },
      ])

      toast.success(`${modeLabel} for ${fresh.title}`)
    } catch {
      toast.error(`Could not restore password for ${item.title}`)
    } finally {
      setBusyAction(null)
    }
  }

  const handleRequestUndoChangedItem = (item: ScannedVaultItemForReuse) => {
    const prevPw = item.workflow.passwordHistory?.[0]?.password || item.workflow.restorePoint?.originalPassword
    if (!prevPw) {
      toast.error("No previous password found in history for this item")
      return
    }
    setConfirmState({
      title: `Move "${item.title}" back to Not started?`,
      message:
        "This restores the previous Vault password, resets its status to Not started, and logs the restore line in the item's Notes.",
      confirmLabel: "Restore & mark Not started",
      danger: true,
      onConfirm: async () => {
        await performRestorePassword(item, prevPw, "Restored previous password")
      },
    })
  }

  const handleRequestRestoreHistoryEntry = (item: ScannedVaultItemForReuse, histPw: string) => {
    setConfirmState({
      title: `Restore previous password for "${item.title}"?`,
      message:
        "The current password will be preserved in encrypted history, the previous password will become active in the Vault, and a restore note line will be added.",
      confirmLabel: "Restore password",
      danger: true,
      onConfirm: async () => {
        await performRestorePassword(item, histPw, "Restored selected historical password")
      },
    })
  }

  const handleRequestUndoWholeBatch = (batchId: string) => {
    const batch = batches.find((b) => b.batchId === batchId)
    if (!batch) return
    setConfirmState({
      title: `Undo entire batch (${batch.items.length} items)?`,
      message:
        "All items changed in this batch will be restored to their saved Restore Point passwords with restore lines added to Notes, and pending staged items will return to Not started.",
      confirmLabel: "Undo whole batch",
      danger: true,
      onConfirm: async () => {
        setBusyAction(`undo-batch:${batchId}`)
        try {
          const ids = batch.items.map((i) => i.id)
          const hydrated = await onHydrateItemDetails(ids)
          const nowDate = new Date()
          const nowIso = nowDate.toISOString()

          const updates: Array<{
            id: string
            password?: string
            notes?: string | null
            item_metadata: Record<string, any>
          }> = []

          for (const item of batch.items) {
            const fresh = hydrated[item.id] || item
            const prevWf = readItemReuseWorkflow(fresh.item_metadata)
            const curPw = fresh.currentPassword || item.currentPassword
            const originalPw = prevWf.restorePoint?.originalPassword

            const wasChanged = prevWf.status === "changed" && typeof originalPw === "string" && curPw !== originalPw
            const nextHistory = wasChanged
              ? [{ password: curPw, changedAt: nowIso, restoredFrom: true, batchId }, ...(prevWf.passwordHistory || [])]
              : prevWf.passwordHistory || []

            const nextWf: ItemReuseWorkflow = {
              ...prevWf,
              status: "not_started",
              pendingPassword: undefined,
              changedAt: undefined,
              batchId: undefined,
              batchCreatedAt: undefined,
              restorePoint: undefined,
              passwordHistory: nextHistory,
            }

            if (wasChanged && typeof originalPw === "string") {
              updates.push({
                id: item.id,
                password: originalPw,
                notes: appendPasswordRestoreNote(fresh.notes, curPw, originalPw, nowDate),
                item_metadata: mergeReuseWorkflowMetadata(fresh.item_metadata, nextWf),
              })
            } else {
              updates.push({
                id: item.id,
                item_metadata: mergeReuseWorkflowMetadata(fresh.item_metadata, nextWf),
              })
            }
          }

          await onPersistRowUpdates(updates)
          if (activeQueueBatchId === batchId) {
            setActiveQueueBatchId(null)
            setActiveQueueItemId(null)
          }
          toast.success(`Undid batch across ${updates.length} items`)
        } catch {
          toast.error("Could not undo batch. Please try again.")
        } finally {
          setBusyAction(null)
        }
      },
    })
  }

  if (!hasScanned) {
    return (
      <div className="p-6 sm:p-10 rounded-2xl bg-slate-900/70 border border-white/10 text-center space-y-3">
        <KeyRound className="h-10 w-10 text-violet-300 mx-auto" />
        <h2 className="text-base font-black text-white">Scan Vault to Find Reused Passwords</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          Passwords are never fetched automatically on page load. Click <strong>Run Security Audit</strong> to group any items sharing a password, build unique new passwords, confirm updates one at a time, and keep full restore history.
        </p>
        <HealthTooltip content="Scan your Vault logins on demand to detect reused passwords">
          <button
            type="button"
            disabled={isScanning}
            onClick={onRunScan}
            className="h-10 px-5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isScanning ? "animate-spin" : ""}`} />
            <span>{isScanning ? "Scanning Vault..." : "Scan for Reused Passwords"}</span>
          </button>
        </HealthTooltip>
      </div>
    )
  }

  const totalReusedItems = reusedGroups.reduce((sum, g) => sum + g.items.length, 0)
  const totalStagedItems = scopedItems.filter((i) => i.workflow.status === "ready").length
  const totalChangedItems = scopedItems.filter((i) => i.workflow.status === "changed").length

  const renderHistoryDrawer = (item: ScannedVaultItemForReuse) => {
    const wf = item.workflow
    return (
      <div className="p-3 rounded-xl bg-slate-900 border border-white/10 space-y-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
          <Lock className="h-3 w-3 text-cyan-300" />
          Encrypted Password History (never auto-deleted)
        </div>
        {!wf.passwordHistory || wf.passwordHistory.length === 0 ? (
          <div className="text-xs text-slate-400">
            No replaced passwords recorded for this item yet.
          </div>
        ) : (
          <div className="space-y-1.5">
            {wf.passwordHistory.map((hist, hIdx) => {
              const hKey = `hist:${item.id}:${hIdx}`
              const shown = Boolean(revealedSecrets[hKey])
              return (
                <div
                  key={hKey}
                  className="p-2 rounded-lg bg-slate-950 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <code className="font-mono text-slate-200 break-all">
                      {shown ? hist.password : "••••••••••••"}
                    </code>
                    <div className="text-[11px] text-slate-400">
                      Saved {formatLocalDateTime(hist.changedAt)}
                      {hist.restoredFrom ? " • Snapshot before restore" : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <HealthTooltip content={shown ? "Hide password" : "Show historical password"}>
                      <button
                        type="button"
                        onClick={() => toggleReveal(hKey)}
                        className="h-7 px-2 rounded bg-white/5 hover:bg-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {shown ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Copy historical password (clears clipboard in 30s)">
                      <button
                        type="button"
                        onClick={() => copySecretSafe(hist.password, "Previous password")}
                        className="h-7 px-2 rounded bg-white/5 hover:bg-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Restore this previous password back to active in the Vault">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleRequestRestoreHistoryEntry(item, hist.password)}
                        className="h-7 px-2.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore previous password
                      </button>
                    </HealthTooltip>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4 max-w-full overflow-x-hidden">
      {/* Top Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <HealthTooltip content="Groups of 2 or more Vault items sharing the exact same password">
          <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-violet-500/30">
            <div className="text-[10px] font-black uppercase tracking-wider text-violet-200">Reuse Groups</div>
            <div className="text-2xl font-black text-white">{reusedGroups.length}</div>
            <div className="text-[11px] text-violet-200/80">{totalReusedItems} total items</div>
          </div>
        </HealthTooltip>
        <HealthTooltip content="Items with staged pending passwords waiting for you to update the website">
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-200">New Password Ready</div>
            <div className="text-2xl font-black text-white">{totalStagedItems}</div>
            <div className="text-[11px] text-amber-200/80">In step-by-step queue</div>
          </div>
        </HealthTooltip>
        <HealthTooltip content="Items you have already confirmed changing on their website">
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-200">Changed on Site</div>
            <div className="text-2xl font-black text-white">{totalChangedItems}</div>
            <div className="text-[11px] text-emerald-200/80">With encrypted history &amp; note</div>
          </div>
        </HealthTooltip>
        <HealthTooltip content="Saved batches with automatic pre-change restore points">
          <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-white/10">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Saved Batches</div>
            <div className="text-2xl font-black text-white">{batches.length}</div>
            <div className="text-[11px] text-slate-400">One-click undo ready</div>
          </div>
        </HealthTooltip>
      </div>

      {/* Step-by-Step One-at-a-Time Change Queue */}
      {activeBatch && (
        <section className="rounded-2xl border border-cyan-500/35 bg-slate-900/90 overflow-hidden">
          <div className="px-4 py-3 bg-cyan-950/40 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-2">
            <HealthTooltip content="Work through staged items one website at a time; your old password stays active until you confirm">
              <div className="flex items-center gap-2 min-w-0">
                <ListChecks className="h-4 w-4 text-cyan-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-black uppercase tracking-wider text-cyan-100">
                    One-at-a-Time Change Queue
                  </div>
                  <div className="text-[11px] text-cyan-200/80">
                    {activeBatch.changedCount} of {activeBatch.items.length} changed •{" "}
                    {activeQueueItems.length} remaining
                  </div>
                </div>
              </div>
            </HealthTooltip>

            <div className="flex items-center gap-2 flex-wrap">
              {batches.length > 1 && (
                <HealthTooltip content="Switch between saved change batches">
                  <select
                    value={activeBatch.batchId}
                    onChange={(e) => {
                      setActiveQueueBatchId(e.target.value)
                      setActiveQueueItemId(null)
                    }}
                    className="h-8 px-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-slate-200 cursor-pointer"
                  >
                    {batches.map((b, i) => (
                      <option key={b.batchId} value={b.batchId}>
                        Batch {i + 1} ({b.changedCount}/{b.items.length} changed)
                      </option>
                    ))}
                  </select>
                </HealthTooltip>
              )}
              <HealthTooltip content="Pause queue and come back later without losing progress">
                <button
                  type="button"
                  onClick={() => {
                    setActiveQueueBatchId(null)
                    setActiveQueueItemId(null)
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" /> Hide Queue
                </button>
              </HealthTooltip>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {/* Progress bar + item chips */}
            <div className="space-y-2">
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden border border-white/10">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{
                    width: `${
                      activeBatch.items.length > 0
                        ? Math.round((activeBatch.changedCount / activeBatch.items.length) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeBatch.items.map((it) => {
                  const isCur = currentQueueItem?.id === it.id
                  const isDone = it.workflow.status === "changed"
                  const isReady = it.workflow.status === "ready"
                  return (
                    <HealthTooltip
                      key={it.id}
                      content={`${it.title}: ${isDone ? "Changed on site" : isReady ? "New password ready (tap to focus)" : "Not started"}`}
                    >
                      <button
                        type="button"
                        onClick={() => isReady && setActiveQueueItemId(it.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border max-w-full ${
                          isCur
                            ? "bg-cyan-500/25 border-cyan-400 text-white"
                            : isDone
                              ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
                              : isReady
                                ? "bg-amber-500/10 border-amber-500/30 text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                                : "bg-slate-950 border-white/10 text-slate-400"
                        }`}
                      >
                        {isDone && <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />}
                        <span className="truncate max-w-[140px]">{it.title}</span>
                      </button>
                    </HealthTooltip>
                  )
                })}
              </div>
            </div>

            {currentQueueItem ? (
              <div className="p-4 rounded-xl bg-slate-950/90 border border-white/10 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white break-words">{currentQueueItem.title}</div>
                    <div className="text-xs text-slate-400 break-all">
                      {currentQueueItem.username || "No username saved"}
                    </div>
                    {(() => {
                      const safeUrl = normalizeSafeExternalUrl(currentQueueItem.website)
                      if (!currentQueueItem.website) return null
                      return safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-cyan-300 hover:underline inline-flex items-center gap-1 break-all mt-0.5"
                        >
                          <span>{currentQueueItem.website}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <div className="text-xs text-slate-400 break-all mt-0.5">{currentQueueItem.website}</div>
                      )
                    })()}
                  </div>

                  {(() => {
                    const safeUrl = normalizeSafeExternalUrl(currentQueueItem.website)
                    return safeUrl ? (
                      <HealthTooltip content="Open this website in a new tab so you can sign in and update your password">
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Site
                        </a>
                      </HealthTooltip>
                    ) : null
                  })()}
                </div>

                {/* Current working password vs Staged new password */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-900 border border-white/10 space-y-1.5 min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Current Vault Password (Active)
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-xs font-mono text-slate-200 break-all min-w-0">
                        {revealedSecrets[`q-cur-${currentQueueItem.id}`]
                          ? currentQueueItem.currentPassword
                          : "••••••••••••"}
                      </code>
                      <div className="flex items-center gap-1 shrink-0">
                        <HealthTooltip content="Show or hide current Vault password">
                          <button
                            type="button"
                            onClick={() => toggleReveal(`q-cur-${currentQueueItem.id}`)}
                            className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 inline-flex items-center justify-center cursor-pointer"
                            aria-label="Toggle current password visibility"
                          >
                            {revealedSecrets[`q-cur-${currentQueueItem.id}`] ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Copy current password (auto-clears clipboard in 30s)">
                          <button
                            type="button"
                            onClick={() => copySecretSafe(currentQueueItem.currentPassword, "Current password")}
                            className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-200">
                      New Staged Password (Pending)
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-xs font-mono text-amber-100 break-all min-w-0">
                        {revealedSecrets[`q-new-${currentQueueItem.id}`]
                          ? currentQueueItem.workflow.pendingPassword || ""
                          : "••••••••••••"}
                      </code>
                      <div className="flex items-center gap-1 shrink-0">
                        <HealthTooltip content="Show or hide the new staged password">
                          <button
                            type="button"
                            onClick={() => toggleReveal(`q-new-${currentQueueItem.id}`)}
                            className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-amber-100 inline-flex items-center justify-center cursor-pointer"
                            aria-label="Toggle new password visibility"
                          >
                            {revealedSecrets[`q-new-${currentQueueItem.id}`] ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Copy new staged password to paste on the website (clears in 30s)">
                          <button
                            type="button"
                            onClick={() =>
                              copySecretSafe(currentQueueItem.workflow.pendingPassword || "", "New password")
                            }
                            className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-bold text-amber-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy New
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Primary Confirm / Skip Actions */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <HealthTooltip content="Replace the Vault password with the new password, save the old one to history, and log the change in Notes">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleConfirmChangedOnSite(currentQueueItem)}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-black text-white inline-flex items-center justify-center gap-2 cursor-pointer flex-1 sm:flex-initial"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>I changed it on this site</span>
                    </button>
                  </HealthTooltip>

                  <HealthTooltip content="Move to the next item and leave this one as Not started with its old Vault password unchanged">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleSkipForNow(currentQueueItem)}
                      className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>Skip for now</span>
                    </button>
                  </HealthTooltip>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    All ready items in this batch have been processed ({activeBatch.changedCount} of{" "}
                    {activeBatch.items.length} changed on site).
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Batch Restore Points & Changed Items Tracking (Fail-safe) */}
      {(batches.length > 0 || workflowTrackedChangedItems.length > 0) && (
        <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <HealthTooltip content="Automatic restore points saved before each batch so you can roll back an entire batch or a single item anytime">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-200">
                  Batch Restore Points &amp; Fail-Safe Undo
                </span>
              </div>
            </HealthTooltip>
            {batches.some((b) => b.readyCount > 0) && !activeBatch && (
              <HealthTooltip content="Resume working through your staged items one at a time">
                <button
                  type="button"
                  onClick={() => {
                    const nextB = batches.find((b) => b.readyCount > 0)
                    if (nextB) {
                      setActiveQueueBatchId(nextB.batchId)
                      setActiveQueueItemId(null)
                    }
                  }}
                  className="h-8 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" /> Resume Queue
                </button>
              </HealthTooltip>
            )}
          </div>

          {batches.length > 0 && (
            <div className="space-y-2">
              {batches.map((b, idx) => (
                <div
                  key={b.batchId}
                  className="p-3 rounded-xl bg-slate-950 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                      <span>Restore Point Batch {idx + 1}</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-200">
                        {b.changedCount} / {b.items.length} changed
                      </span>
                      {b.readyCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-200">
                          {b.readyCount} ready
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Saved {formatLocalDateTime(b.createdAt) || "before batch start"} •{" "}
                      {b.items.map((x) => x.title).slice(0, 4).join(", ")}
                      {b.items.length > 4 ? ` +${b.items.length - 4} more` : ""}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {b.readyCount > 0 && (
                      <HealthTooltip content="Open the one-at-a-time queue for this batch">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveQueueBatchId(b.batchId)
                            setActiveQueueItemId(null)
                          }}
                          className="h-8 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-bold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="h-3 w-3" /> Queue ({b.readyCount})
                        </button>
                      </HealthTooltip>
                    )}
                    <HealthTooltip content="Restore every item in this batch back to its original pre-batch password">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleRequestUndoWholeBatch(b.batchId)}
                        className="h-8 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" /> Undo this whole batch
                      </button>
                    </HealthTooltip>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Changed items quick review (stay visible even after they leave their reused group) */}
          {workflowTrackedChangedItems.some((i) => i.workflow.status === "changed") && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-200">
                Changed on Site (Removed from Reuse Groups)
              </div>
              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-slate-950 overflow-hidden">
                {workflowTrackedChangedItems
                  .filter((i) => i.workflow.status === "changed")
                  .map((item) => (
                    <div key={`changed-${item.id}`} className="p-3 space-y-2.5 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                            <span className="font-bold text-white break-words">{item.title}</span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-200">
                              Changed {formatLocalDateTime(item.workflow.changedAt)}
                            </span>
                          </div>
                          {item.website && (
                            <div className="text-[11px] text-slate-400 break-all">{item.website}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <HealthTooltip content="Show or restore previous passwords saved in encrypted history">
                            <button
                              type="button"
                              onClick={async () => {
                                await onHydrateItemDetails([item.id])
                                setExpandedHistories((p) => ({ ...p, [item.id]: !p[item.id] }))
                              }}
                              className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <History className="h-3.5 w-3.5" />
                              <span>History ({item.workflow.passwordHistory?.length || 0})</span>
                            </button>
                          </HealthTooltip>
                          <HealthTooltip content="Undo confirming this change: move back to Not started and restore old password">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleRequestUndoChangedItem(item)}
                              className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Undo change
                            </button>
                          </HealthTooltip>
                        </div>
                      </div>
                      {expandedHistories[item.id] && renderHistoryDrawer(item)}
                    </div>
                  ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Search & Status Filter Bar */}
      <div className="p-2.5 rounded-2xl bg-slate-900/85 border border-white/10 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter reused groups by name, site, or username..."
            className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-950 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <HealthTooltip content="Filter reused items by workflow status">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 px-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-200 cursor-pointer"
          >
            <option value="all">All statuses</option>
            <option value="not_started">Not started</option>
            <option value="ready">New password ready</option>
            <option value="changed">Changed on site</option>
          </select>
        </HealthTooltip>
      </div>

      {/* Reused Password Group Cards */}
      {filteredGroups.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/70 border border-white/10 text-center space-y-2">
          <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
          <div className="text-sm font-black text-white">
            {reusedGroups.length === 0
              ? "Great news — no reused passwords found!"
              : "No reused password groups match this filter."}
          </div>
          <p className="text-xs text-slate-400">
            {reusedGroups.length === 0
              ? "All scanned Vault passwords are unique."
              : "Clear your search or status filter to see all groups."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map((group) => {
            const isExpanded = expandedGroups[group.groupKey] ?? group.groupNumber === 1
            const selectedIds = selectedByGroup[group.groupKey] || []
            const selectedSet = new Set(selectedIds)
            const rule = getRuleForGroup(group.groupKey)
            const sharedRevealKey = `shared:${group.groupKey}`
            const showShared = Boolean(revealedSecrets[sharedRevealKey])
            const previewRevealAllKey = `preview-all:${group.groupKey}`
            const showAllPreviews = Boolean(revealedSecrets[previewRevealAllKey])
            const readyInGroup = group.items.filter((i) => i.workflow.status === "ready")

            const selectedWithIndices = group.items
              .map((item, idx) => ({ item, itemNumber: idx + 1 }))
              .filter(({ item }) => selectedSet.has(item.id))

            const firstSample = group.items[0]
            const firstSiteCode = firstSample ? extractSiteCode(firstSample.website, firstSample.title) : "sit"

            return (
              <div
                key={group.groupKey}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden"
              >
                {/* Group Card Header */}
                <div className="px-4 py-3 bg-slate-950/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <HealthTooltip content="Expand or collapse this reused password group to pick items and build new passwords">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => ({ ...prev, [group.groupKey]: !isExpanded }))
                      }
                      aria-expanded={isExpanded}
                      className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                      )}
                      <Layers className="h-4 w-4 text-violet-300 shrink-0" />
                      <span className="text-sm font-black text-white">
                        Group {group.groupNumber} - {group.items.length} items
                      </span>
                      {readyInGroup.length > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/35 text-[10px] font-bold text-amber-200">
                          {readyInGroup.length} ready
                        </span>
                      )}
                    </button>
                  </HealthTooltip>

                  {/* Masked Shared Password + Show/Hide & Copy */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Shared password:
                    </span>
                    <code className="px-2 py-1 rounded-lg bg-slate-900 border border-white/10 text-xs font-mono text-slate-200 break-all max-w-[200px]">
                      {showShared ? group.sharedPassword : "••••••••••••"}
                    </code>
                    <HealthTooltip content={showShared ? "Hide shared password" : "Show shared password"}>
                      <button
                        type="button"
                        onClick={() => toggleReveal(sharedRevealKey)}
                        className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {showShared ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{showShared ? "Hide" : "Show"}</span>
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Copy shared password (auto-clears clipboard in 30s)">
                      <button
                        type="button"
                        onClick={() => copySecretSafe(group.sharedPassword, "Shared password")}
                        className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </button>
                    </HealthTooltip>
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-3 sm:p-4 space-y-4 border-t border-white/10">
                    {/* Selection Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <HealthTooltip content="Select every item in this group">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedByGroup((prev) => ({
                                ...prev,
                                [group.groupKey]: group.items.map((x) => x.id),
                              }))
                            }
                            className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
                          >
                            Select all ({group.items.length})
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Clear item selection in this group">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedByGroup((prev) => ({ ...prev, [group.groupKey]: [] }))
                            }
                            className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-400 cursor-pointer"
                          >
                            Select none
                          </button>
                        </HealthTooltip>
                        <span className="text-[11px] text-slate-400">
                          {selectedIds.length} selected
                        </span>
                      </div>

                      {readyInGroup.length > 0 && (
                        <HealthTooltip content="Jump to the step-by-step queue for staged items in this group">
                          <button
                            type="button"
                            onClick={() => {
                              const bId = readyInGroup[0]?.workflow.batchId || null
                              setActiveQueueBatchId(bId)
                              setActiveQueueItemId(readyInGroup[0]?.id || null)
                            }}
                            className="h-8 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/35 text-xs font-bold text-cyan-100 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" /> Start Queue ({readyInGroup.length} ready)
                          </button>
                        </HealthTooltip>
                      )}
                    </div>

                    {/* Items in Group */}
                    <div className="rounded-xl border border-white/10 bg-slate-950 divide-y divide-white/5 overflow-hidden">
                      {group.filteredItems.map((item) => {
                        const itemNumber = group.items.findIndex((x) => x.id === item.id) + 1
                        const isChecked = selectedSet.has(item.id)
                        const safeUrl = normalizeSafeExternalUrl(item.website)
                        const siteCode = extractSiteCode(item.website, item.title)
                        const wf = item.workflow
                        const historyOpen = Boolean(expandedHistories[item.id])

                        const statusPill =
                          wf.status === "changed" ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-200 inline-flex items-center gap-1">
                              <Check className="h-3 w-3" /> Changed on site
                              {wf.changedAt ? ` (${formatLocalDateTime(wf.changedAt)})` : ""}
                            </span>
                          ) : wf.status === "ready" ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-200">
                              New password ready
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-white/10 text-[10px] font-bold text-slate-300">
                              Not started
                            </span>
                          )

                        return (
                          <div key={item.id} className="p-3 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <HealthTooltip content="Include this item in your batch of new passwords">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      const checked = e.target.checked
                                      setSelectedByGroup((prev) => {
                                        const cur = prev[group.groupKey] || []
                                        return {
                                          ...prev,
                                          [group.groupKey]: checked
                                            ? Array.from(new Set([...cur, item.id]))
                                            : cur.filter((id) => id !== item.id),
                                        }
                                      })
                                    }}
                                    className="mt-1 h-4 w-4 accent-cyan-500 cursor-pointer shrink-0"
                                  />
                                </HealthTooltip>

                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
                                      #{itemNumber}
                                    </span>
                                    <span className="text-sm font-bold text-white break-words">
                                      {item.title}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/25 text-[10px] font-mono text-violet-200">
                                      {`{site}`}: {siteCode}
                                    </span>
                                    {statusPill}
                                  </div>

                                  <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400">
                                    {item.website &&
                                      (safeUrl ? (
                                        <HealthTooltip content="Open this website in a new tab">
                                          <a
                                            href={safeUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-cyan-300 hover:underline inline-flex items-center gap-1 break-all"
                                          >
                                            <span>{item.website}</span>
                                            <ExternalLink className="h-3 w-3 shrink-0" />
                                          </a>
                                        </HealthTooltip>
                                      ) : (
                                        <span className="break-all">{item.website}</span>
                                      ))}
                                    {item.username && (
                                      <span className="text-[11px] text-slate-400 break-all">
                                        • {item.username}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                {wf.status === "ready" && wf.pendingPassword && (
                                  <HealthTooltip content="Open this item right in the step-by-step queue">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveQueueBatchId(wf.batchId || null)
                                        setActiveQueueItemId(item.id)
                                      }}
                                      className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-bold text-amber-100 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Play className="h-3 w-3" /> Change Now
                                    </button>
                                  </HealthTooltip>
                                )}

                                {wf.status === "changed" && (
                                  <HealthTooltip content="Undo confirm: mark item Not started and restore its previous Vault password">
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() => handleRequestUndoChangedItem(item)}
                                      className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <RotateCcw className="h-3 w-3" /> Undo
                                    </button>
                                  </HealthTooltip>
                                )}

                                <HealthTooltip content="View encrypted password history and restore any earlier password">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onHydrateItemDetails([item.id])
                                      setExpandedHistories((p) => ({ ...p, [item.id]: !historyOpen }))
                                    }}
                                    className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <History className="h-3.5 w-3.5" />
                                    <span>History ({wf.passwordHistory?.length || 0})</span>
                                  </button>
                                </HealthTooltip>

                                <HealthTooltip content="Open this record inside Vault">
                                  <button
                                    type="button"
                                    onClick={() => onOpenInVault(item.id)}
                                    className="h-8 px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-bold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <span>Vault</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </button>
                                </HealthTooltip>
                              </div>
                            </div>

                            {/* Encrypted Password History Accordion per Item */}
                            {historyOpen && <div className="ml-0 sm:ml-6">{renderHistoryDrawer(item)}</div>}
                          </div>
                        )
                      })}
                    </div>

                    {/* Section 2: Rule Builder & Live Preview */}
                    <section className="rounded-xl border border-cyan-500/25 bg-slate-950/90 p-3.5 sm:p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <HealthTooltip content="Customize a rule using Prefix, Middle Insert, and Suffix with {site} and {n} tokens, or generate unique random passwords per item">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-cyan-300 shrink-0" />
                            <h3 className="text-xs font-black uppercase tracking-wider text-cyan-100">
                              Build New Passwords ({selectedIds.length} selected)
                            </h3>
                          </div>
                        </HealthTooltip>

                        <span className="text-[11px] text-slate-400">
                          Tokens: <code className="text-violet-300">{`{site}`}</code> = first 3 letters (e.g.{" "}
                          <span className="text-slate-200">{firstSiteCode}</span>),{" "}
                          <code className="text-violet-300">{`{n}`}</code> = # in group
                        </span>
                      </div>

                      {/* Rule Builder Controls */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <HealthTooltip content="Characters placed at the very start of the new password. Supports {site} and {n}.">
                              <label className="text-[11px] font-bold text-slate-300">Prefix</label>
                            </HealthTooltip>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRuleForGroup(group.groupKey, (r) => ({ ...r, prefix: `${r.prefix}{site}` }))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-violet-200 cursor-pointer"
                              >
                                +{`{site}`}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRuleForGroup(group.groupKey, (r) => ({ ...r, prefix: `${r.prefix}{n}` }))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-violet-200 cursor-pointer"
                              >
                                +{`{n}`}
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={rule.prefix}
                            onChange={(e) =>
                              updateRuleForGroup(group.groupKey, (r) => ({ ...r, prefix: e.target.value }))
                            }
                            placeholder="e.g. !"
                            className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-white/10 text-white placeholder-slate-500 font-mono text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <HealthTooltip content="Text inserted into the middle of the password after N characters. Supports {site} and {n}.">
                              <label className="text-[11px] font-bold text-slate-300">Insert in Middle</label>
                            </HealthTooltip>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRuleForGroup(group.groupKey, (r) => ({
                                    ...r,
                                    insertText: `${r.insertText}{site}`,
                                  }))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-violet-200 cursor-pointer"
                              >
                                +{`{site}`}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRuleForGroup(group.groupKey, (r) => ({
                                    ...r,
                                    insertText: `${r.insertText}{n}`,
                                  }))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-violet-200 cursor-pointer"
                              >
                                +{`{n}`}
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={rule.insertText}
                            onChange={(e) =>
                              updateRuleForGroup(group.groupKey, (r) => ({ ...r, insertText: e.target.value }))
                            }
                            placeholder="e.g. #{site}"
                            className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-white/10 text-white placeholder-slate-500 font-mono text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <HealthTooltip content="Insert the middle text after this many characters of the password">
                            <label className="text-[11px] font-bold text-slate-300 block">
                              After N characters
                            </label>
                          </HealthTooltip>
                          <input
                            type="number"
                            min={0}
                            max={64}
                            value={rule.insertAfter}
                            onChange={(e) =>
                              updateRuleForGroup(group.groupKey, (r) => ({
                                ...r,
                                insertAfter: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-white/10 text-white font-mono text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <HealthTooltip content="Characters placed at the very end. Default _{site}{n} gives every site a unique ending.">
                              <label className="text-[11px] font-bold text-slate-300">Suffix</label>
                            </HealthTooltip>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRuleForGroup(group.groupKey, (r) => ({ ...r, suffix: `${r.suffix}{site}` }))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-violet-200 cursor-pointer"
                              >
                                +{`{site}`}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRuleForGroup(group.groupKey, (r) => ({ ...r, suffix: `${r.suffix}{n}` }))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-violet-200 cursor-pointer"
                              >
                                +{`{n}`}
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={rule.suffix}
                            onChange={(e) =>
                              updateRuleForGroup(group.groupKey, (r) => ({ ...r, suffix: e.target.value }))
                            }
                            placeholder="e.g. _{site}{n}"
                            className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-white/10 text-white placeholder-slate-500 font-mono text-xs"
                          />
                        </div>
                      </div>

                      {/* Preview List for Selected Items */}
                      {selectedWithIndices.length === 0 ? (
                        <div className="p-3 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-400">
                          Check one or more items above to preview and stage their new passwords.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-300">
                              Live Preview ({selectedWithIndices.length} item{selectedWithIndices.length === 1 ? "" : "s"})
                            </span>
                            <HealthTooltip content="Show or hide all new password previews in this list">
                              <button
                                type="button"
                                onClick={() => toggleReveal(previewRevealAllKey)}
                                className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                              >
                                {showAllPreviews ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                <span>{showAllPreviews ? "Hide all previews" : "Show all previews"}</span>
                              </button>
                            </HealthTooltip>
                          </div>

                          <div className="rounded-xl border border-white/10 bg-slate-900 divide-y divide-white/5 overflow-hidden">
                            {selectedWithIndices.map(({ item, itemNumber }) => {
                              const newPw = getItemPreviewPassword(group.groupKey, item, itemNumber)
                              const hasRandom = Boolean(randomOverridesByItem[item.id])
                              const randLen = randomLengthByItem[item.id] ?? 20
                              const rowRevealKey = `preview:${item.id}`
                              const isRevealed = showAllPreviews || Boolean(revealedSecrets[rowRevealKey])

                              return (
                                <div
                                  key={`prev-${item.id}`}
                                  className="p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs"
                                >
                                  <div className="min-w-0 space-y-1 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-bold text-white break-words">
                                        #{itemNumber} {item.title}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                          hasRandom
                                            ? "bg-emerald-500/15 text-emerald-200 border border-emerald-500/30"
                                            : "bg-cyan-500/15 text-cyan-200 border border-cyan-500/30"
                                        }`}
                                      >
                                        {hasRandom ? `Random (${newPw.length} chars)` : `Rule (${newPw.length} chars)`}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <code className="px-2 py-1 rounded bg-slate-950 border border-white/10 font-mono text-amber-100 break-all max-w-full">
                                        {isRevealed ? newPw : "••••••••••••"}
                                      </code>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                    <HealthTooltip content="Show or hide this item's new password preview">
                                      <button
                                        type="button"
                                        onClick={() => toggleReveal(rowRevealKey)}
                                        className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        {isRevealed ? (
                                          <EyeOff className="h-3.5 w-3.5" />
                                        ) : (
                                          <Eye className="h-3.5 w-3.5" />
                                        )}
                                        <span>{isRevealed ? "Hide" : "Show"}</span>
                                      </button>
                                    </HealthTooltip>

                                    <HealthTooltip content="Copy this preview password (clears clipboard in 30s)">
                                      <button
                                        type="button"
                                        onClick={() => copySecretSafe(newPw, "Preview password")}
                                        className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Copy className="h-3.5 w-3.5" /> Copy
                                      </button>
                                    </HealthTooltip>

                                    <HealthTooltip content="Choose random password length (16–24 characters)">
                                      <select
                                        value={randLen}
                                        onChange={(e) =>
                                          setRandomLengthByItem((p) => ({
                                            ...p,
                                            [item.id]: Number(e.target.value),
                                          }))
                                        }
                                        className="h-8 px-2 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-200 cursor-pointer"
                                      >
                                        {[16, 18, 20, 22, 24].map((n) => (
                                          <option key={n} value={n}>
                                            {n} chars
                                          </option>
                                        ))}
                                      </select>
                                    </HealthTooltip>

                                    <HealthTooltip content="Generate a strong unique random password (16–24 chars) for this important account">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setRandomOverridesByItem((p) => ({
                                            ...p,
                                            [item.id]: generateUniqueRandomPassword(randLen),
                                          }))
                                        }
                                        className="h-8 px-2.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/35 text-xs font-bold text-violet-100 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Dices className="h-3.5 w-3.5" />
                                        <span>Generate unique random password</span>
                                      </button>
                                    </HealthTooltip>

                                    {hasRandom && (
                                      <HealthTooltip content="Switch this item back to the group rule builder">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setRandomOverridesByItem((p) => {
                                              const next = { ...p }
                                              delete next[item.id]
                                              return next
                                            })
                                          }
                                          className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 cursor-pointer"
                                        >
                                          Use rule
                                        </button>
                                      </HealthTooltip>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-400">
                              Staging saves an automatic restore point and prepares your queue without changing Vault passwords yet.
                            </span>
                            <HealthTooltip content="Stage these passwords as pending and start the one-at-a-time queue">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleStageNewPasswords(group)}
                                className="min-h-[40px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer"
                              >
                                <Sparkles className="h-4 w-4" />
                                <span>
                                  {busyAction === `stage:${group.groupKey}`
                                    ? "Staging..."
                                    : `Stage new passwords (${selectedWithIndices.length})`}
                                </span>
                              </button>
                            </HealthTooltip>
                          </div>
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Confirmation Dialog (never contains plaintext passwords) */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[100050] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !busyAction && setConfirmState(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-white">{confirmState.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{confirmState.message}</p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setConfirmState(null)}
                className="h-9 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  const fn = confirmState.onConfirm
                  setConfirmState(null)
                  await fn()
                }}
                className={`h-9 px-4 rounded-xl text-xs font-black text-white cursor-pointer disabled:opacity-50 ${
                  confirmState.danger
                    ? "bg-rose-600 hover:bg-rose-500"
                    : "bg-cyan-600 hover:bg-cyan-500"
                }`}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
