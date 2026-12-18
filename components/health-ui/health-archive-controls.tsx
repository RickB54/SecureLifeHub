"use client"

import React, { useState, useMemo } from "react"
import { Archive, ArchiveRestore, CheckSquare, ChevronDown, ChevronRight, Search } from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "./health-tooltip"
import { CollapseAllToggle } from "./collapse-all-toggle"
import {
  batchSetArchived,
  buildArchiveUpdates,
  classifyHealthRecordGroup,
  confirmArchiveRecord,
  isRecordArchived,
  setSingleRecordArchived,
  type ArchiveSafetyKind,
} from "@/lib/health-archive"

export function ArchivedBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-700/80 border border-slate-600 text-[10px] font-bold text-slate-300 uppercase tracking-wider">
      <Archive className="h-2.5 w-2.5" /> Archived
    </span>
  )
}

export function ShowArchivedToggle({
  showArchived,
  archivedCount,
  onToggle,
  tooltip,
}: {
  showArchived: boolean
  archivedCount: number
  onToggle: () => void
  tooltip?: string
}) {
  const tipText = tooltip || "Appointments you archived. Restore them here."
  return (
    <HealthTooltip content={tipText}>
      <button
        type="button"
        onClick={onToggle}
        aria-label={`Archived (${archivedCount}) — ${tipText}`}
        className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
          showArchived
            ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
            : "bg-white/5 hover:bg-white/10 border-white/10 text-slate-300"
        }`}
      >
        <Archive className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Archived</span>
        <span>({archivedCount})</span>
      </button>
    </HealthTooltip>
  )
}

export function ArchiveActionButton({
  item,
  kind = "general",
  allRecords = [],
  updateItem,
  compact = false,
}: {
  item: any
  kind?: ArchiveSafetyKind
  allRecords?: any[]
  updateItem: (id: string, updates: any) => Promise<any>
  compact?: boolean
}) {
  const archived = isRecordArchived(item)
  const runToggle = async () => {
    const res = await setSingleRecordArchived(item, !archived, updateItem)
    if (!res.ok) {
      toast.error(res.error || "Could not update archive status", {
        action: {
          label: "Retry",
          onClick: () => void runToggle(),
        },
      })
      return
    }
    toast.success(archived ? "Restored from Archived" : "Archived (restore anytime from Archived)")
  }
  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!archived && !confirmArchiveRecord(item, kind, allRecords)) return
    await runToggle()
  }
  const tipText = archived
    ? "Restore from Archived to your active list."
    : "Archive: hides it from the list, keeps the record. Restore from Archived."
  return (
    <HealthTooltip content={tipText}>
      <button
        type="button"
        onClick={handleClick}
        aria-label={archived ? "Restore from Archived" : "Archive: hides it from the list, keeps the record. Restore from Archived."}
        className={`${compact ? "p-1.5" : "px-2.5 py-1.5"} rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer`}
      >
        {archived ? <ArchiveRestore className="h-3.5 w-3.5 text-emerald-400" /> : <Archive className="h-3.5 w-3.5 text-amber-400" />}
        {!compact && <span>{archived ? "Restore" : "Archive"}</span>}
      </button>
    </HealthTooltip>
  )
}

/**
 * B5: Dedicated "Archived Items" page (Tools group) — grouped by type, collapsible,
 * searchable, single & multi Unarchive, counts, NO permanent delete.
 */
export function ArchivedItemsPage({
  records,
  updateItem,
}: {
  records: any[]
  updateItem: (id: string, updates: any) => Promise<any>
}) {
  const [search, setSearch] = useState("")
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})

  const archivedItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (records || [])
      .filter(isRecordArchived)
      .filter((r) => {
        if (!q) return true
        return (
          String(r.title || "").toLowerCase().includes(q) ||
          String(r.category || "").toLowerCase().includes(q) ||
          String(r.notes || "").toLowerCase().includes(q)
        )
      })
  }, [records, search])

  const grouped = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const item of archivedItems) {
      const grp = classifyHealthRecordGroup(item)
      const list = map.get(grp) || []
      list.push(item)
      map.set(grp, list)
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [archivedItems])

  const allOpen = grouped.length > 0 && grouped.every(([g]) => openGroups[g] !== false)
  const toggleAll = () => {
    const n = !allOpen
    const next: Record<string, boolean> = {}
    grouped.forEach(([g]) => (next[g] = n))
    setOpenGroups(next)
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleBulkUnarchive = async () => {
    const targets = archivedItems.filter((r) => selectedIds.has(r.id))
    if (!targets.length) return
    setBusy(true)
    try {
      await batchSetArchived(targets, false, updateItem)
      setSelectedIds(new Set())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
            <Archive className="h-5 w-5 text-amber-400" /> Archived Items ({archivedItems.length})
          </h1>
          <p className="text-xs text-slate-400">
            Archived items stay hidden from active lists, search, and Visit Mode. Unarchive anytime — no permanent delete here.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {selectedIds.size > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleBulkUnarchive}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArchiveRestore className="h-4 w-4" /> Unarchive Selected ({selectedIds.size})
            </button>
          )}
          <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAll} />
        </div>
      </div>

      <div className="relative">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search archived Health items..."
          className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
        />
      </div>

      {grouped.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
          No archived items. Use the Archive button on any Health item to declutter without deleting.
        </div>
      ) : (
        <div className="space-y-2.5">
          {grouped.map(([groupName, items]) => {
            const isOpen = openGroups[groupName] !== false
            return (
              <div key={groupName} className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenGroups((p) => ({ ...p, [groupName]: !isOpen }))}
                  className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between text-left hover:bg-white/[0.02] cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                    <span className="text-xs sm:text-sm font-black text-white">{groupName}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-slate-300">
                      {items.length}
                    </span>
                  </div>
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 pt-1 border-t border-slate-800 space-y-1.5">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2 text-xs opacity-85"
                      >
                        <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(item.id)}
                            onChange={() => toggleSelect(item.id)}
                            className="h-4 w-4 accent-emerald-500 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-200 truncate flex items-center gap-1.5">
                              <span className="truncate">{item.title || "Untitled"}</span>
                              <ArchivedBadge />
                            </div>
                            {item.item_metadata?.archivedAt && (
                              <div className="text-[10px] text-slate-500">
                                Archived {new Date(item.item_metadata.archivedAt).toLocaleDateString()}
                              </div>
                            )}
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() => updateItem(item.id, buildArchiveUpdates(item, false))}
                          className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-200 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" /> Unarchive
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
