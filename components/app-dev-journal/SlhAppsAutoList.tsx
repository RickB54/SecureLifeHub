"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react"
import {
  buildAllSlhAppsForJournal,
  type SlhJournalMainAppDef,
  type SlhJournalSubAppDef,
} from "@/lib/slh-app-map"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"

const SLH_APPS_EDITS_KEY = "slh-apps-records-v1"

export interface SlhAppUserEdits {
  status?: string
  platform?: string
  aiAgents?: string
  keep?: string
  account?: string
  notes?: string
  issues?: string
  todo?: string
  updatedAt?: string
}

type EditsMap = Record<string, SlhAppUserEdits>

function statusBadgeCls(status: string): string {
  const s = (status || "").toLowerCase()
  if (s === "retired") return "bg-slate-600/30 border-slate-400/40 text-slate-300"
  if (s === "in progress") return "bg-sky-500/20 border-sky-400/40 text-sky-200"
  if (s === "needs work") return "bg-amber-500/20 border-amber-400/40 text-amber-200"
  if (s === "planned") return "bg-purple-500/20 border-purple-400/40 text-purple-200"
  return "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
}

export default function SlhAppsAutoList() {
  const catalog = useMemo(() => buildAllSlhAppsForJournal(), [])
  const [edits, setEdits] = useState<EditsMap>({})
  const [search, setSearch] = useState("")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sortBy, setSortBy] = useState<"az" | "za" | "status">("az")
  const [groupByKind, setGroupByKind] = useState(false)
  const [statusFilter, setStatusFilter] = useState("ALL")
  const [onlyNotes, setOnlyNotes] = useState(false)
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [onlyTodo, setOnlyTodo] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [activeEditor, setActiveEditor] = useState<{
    id: string
    title: string
    breadcrumb: string
    route: string
    defaultStatus: string
  } | null>(null)

  useEffect(() => {
    try {
      const raw = getActiveLocalItem(SLH_APPS_EDITS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setEdits(parsed)
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const persistEdits = useCallback((next: EditsMap) => {
    setEdits(next)
    try {
      setActiveLocalItem(SLH_APPS_EDITS_KEY, JSON.stringify(next))
    } catch {
      // ignore storage errors
    }
  }, [])

  const updateField = (id: string, patch: Partial<SlhAppUserEdits>) => {
    const prev = edits[id] || {}
    const merged: SlhAppUserEdits = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }
    persistEdits({ ...edits, [id]: merged })
  }

  const clearEditsFor = (id: string) => {
    const next = { ...edits }
    delete next[id]
    persistEdits(next)
  }

  const getStatus = (id: string, fallback = "Stable") =>
    edits[id]?.status?.trim() || fallback

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    const matchesItem = (
      id: string,
      name: string,
      route: string,
      defaultStatus: string
    ): boolean => {
      const e = edits[id]
      const st = e?.status?.trim() || defaultStatus
      if (statusFilter !== "ALL" && st !== statusFilter) return false
      if (onlyNotes && !String(e?.notes || "").trim()) return false
      if (onlyIssues && !String(e?.issues || "").trim()) return false
      if (onlyTodo && !String(e?.todo || "").trim()) return false
      if (!q) return true
      return [
        name,
        route,
        e?.platform || "",
        e?.aiAgents || "",
        e?.notes || "",
        e?.issues || "",
        e?.todo || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    }

    const list = catalog.apps
      .map((app) => {
        const appMatches = matchesItem(app.id, app.name, app.route, "Stable")
        const matchingSubs = app.subApps.filter((s) =>
          matchesItem(s.id, s.name, s.route, s.status)
        )
        if (!appMatches && matchingSubs.length === 0) return null
        return {
          app,
          subApps: q ? (matchingSubs.length > 0 ? matchingSubs : app.subApps) : app.subApps,
        }
      })
      .filter((x): x is { app: SlhJournalMainAppDef; subApps: SlhJournalSubAppDef[] } => Boolean(x))

    list.sort((a, b) => {
      if (sortBy === "za") return b.app.name.localeCompare(a.app.name)
      if (sortBy === "status") {
        return (
          getStatus(a.app.id).localeCompare(getStatus(b.app.id)) ||
          a.app.name.localeCompare(b.app.name)
        )
      }
      return a.app.name.localeCompare(b.app.name)
    })

    return list
  }, [catalog.apps, edits, search, sortBy, statusFilter, onlyNotes, onlyIssues, onlyTodo])

  const activeFilterCount =
    (statusFilter !== "ALL" ? 1 : 0) +
    (groupByKind ? 1 : 0) +
    (onlyNotes ? 1 : 0) +
    (onlyIssues ? 1 : 0) +
    (onlyTodo ? 1 : 0)

  const expandAll = () => {
    const next: Record<string, boolean> = {}
    for (const { app } of filteredApps) {
      if (app.subApps.length > 0) next[app.id] = true
    }
    setExpandedIds(next)
  }

  const collapseAll = () => setExpandedIds({})

  const renderAppGroup = (
    items: Array<{ app: SlhJournalMainAppDef; subApps: SlhJournalSubAppDef[] }>,
    heading?: string
  ) => (
    <div className="space-y-1.5">
      {heading && (
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1 pt-1">
          {heading} ({items.length})
        </div>
      )}
      {items.map(({ app, subApps }) => {
        const isExpanded = Boolean(expandedIds[app.id]) || Boolean(search.trim() && subApps.length > 0)
        const appStatus = getStatus(app.id, "Stable")
        const appEdits = edits[app.id]
        const hasSubs = app.subApps.length > 0

        return (
          <div key={app.id} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#171a26] hover:bg-[#1d2130] border border-white/15">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {hasSubs ? (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedIds((prev) => ({ ...prev, [app.id]: !prev[app.id] }))
                    }
                    aria-label={isExpanded ? `Collapse ${app.name}` : `Expand ${app.name}`}
                    className="p-0.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer shrink-0"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}

                <button
                  type="button"
                  onClick={() =>
                    setActiveEditor({
                      id: app.id,
                      title: app.name,
                      breadcrumb: app.name,
                      route: app.route,
                      defaultStatus: "Stable",
                    })
                  }
                  className="text-left min-w-0 flex-1 flex items-center gap-2 flex-wrap cursor-pointer"
                >
                  <span className="text-sm font-bold text-white break-words">{app.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide border ${
                      app.group === "Core"
                        ? "bg-sky-500/15 border-sky-400/35 text-sky-200"
                        : "bg-violet-500/15 border-violet-400/35 text-violet-200"
                    }`}
                  >
                    {app.group}
                  </span>
                  {hasSubs && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
                      {app.subApps.length} sub
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusBadgeCls(appStatus)}`}
                  >
                    {appStatus}
                  </span>
                  {appEdits?.issues?.trim() && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-300">
                      Issues
                    </span>
                  )}
                  {appEdits?.todo?.trim() && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-[10px] font-semibold text-sky-300">
                      To-Do
                    </span>
                  )}
                </button>
              </div>

              <a
                href={app.route}
                aria-label={`Open ${app.name}`}
                title={`Open ${app.route}`}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-sky-300 shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {hasSubs && isExpanded && (
              <div className="space-y-1 pl-6">
                {subApps.map((sub) => {
                  const subStatus = getStatus(sub.id, sub.status || "Stable")
                  const subEdits = edits[sub.id]
                  return (
                    <div
                      key={sub.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setActiveEditor({
                            id: sub.id,
                            title: sub.name,
                            breadcrumb: `${app.name} › ${sub.name}`,
                            route: sub.route,
                            defaultStatus: sub.status || "Stable",
                          })
                        }
                        className="text-left min-w-0 flex-1 flex items-center gap-2 flex-wrap cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-slate-100">{sub.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full border text-[9px] font-bold ${statusBadgeCls(subStatus)}`}
                        >
                          {subStatus}
                        </span>
                        {subEdits?.issues?.trim() && (
                          <span className="px-1 py-0.5 rounded bg-amber-500/15 text-[9px] font-semibold text-amber-300">
                            Issues
                          </span>
                        )}
                        {subEdits?.todo?.trim() && (
                          <span className="px-1 py-0.5 rounded bg-sky-500/15 text-[9px] font-semibold text-sky-300">
                            To-Do
                          </span>
                        )}
                      </button>
                      <a
                        href={sub.route}
                        aria-label={`Open ${sub.name}`}
                        title={`Open ${sub.route}`}
                        className="p-1 rounded bg-white/5 hover:bg-white/15 text-sky-300 shrink-0"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )

  const coreApps = filteredApps.filter((x) => x.app.group === "Core")
  const quickTools = filteredApps.filter((x) => x.app.group === "Quick Tools")

  return (
    <div className="p-2 sm:p-4 max-w-6xl mx-auto space-y-3 text-white">
      {/* Header counts */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-base font-black text-white">SLH Apps</h2>
          <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-[11px] font-bold text-sky-200">
            {catalog.totalMain} apps
          </span>
          <span className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-[11px] font-bold text-violet-200">
            {catalog.totalSubApps} sub-apps
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={expandAll}
            className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 cursor-pointer"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 cursor-pointer"
          >
            Collapse all
          </button>
        </div>
      </div>

      {/* Search box */}
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search all 24 SLH apps, sub-apps, routes, notes..."
          aria-label="Search SLH Apps"
          className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#181c2a] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
      </div>

      {/* Collapsible Filters & Sort */}
      <div className="rounded-xl bg-[#171b29] border border-white/12 overflow-hidden">
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          className="w-full h-9 px-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-100 hover:bg-white/5 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
            <span>Filters &amp; Sort</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-sky-500/25 border border-sky-400/45 text-[10px] font-bold text-sky-200 leading-none">
                {activeFilterCount}
              </span>
            )}
          </span>
          {filtersOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {filtersOpen && (
          <div className="p-2.5 pt-2 border-t border-white/10 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Sort SLH Apps"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "az" | "za" | "status")}
                className="flex-1 min-w-[130px] h-9 px-2.5 rounded-lg border border-white/15 text-xs"
              >
                <option value="az">Sort: A–Z</option>
                <option value="za">Sort: Z–A</option>
                <option value="status">Sort: Status</option>
              </select>
              <select
                aria-label="Filter SLH Apps by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="flex-1 min-w-[130px] h-9 px-2.5 rounded-lg border border-white/15 text-xs"
              >
                <option value="ALL">All statuses</option>
                <option value="Stable">Stable</option>
                <option value="In Progress">In Progress</option>
                <option value="Needs Work">Needs Work</option>
                <option value="Planned">Planned</option>
                <option value="Retired">Retired</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={groupByKind}
                  onChange={(e) => setGroupByKind(e.target.checked)}
                />
                <span>Group Core / Quick Tools</span>
              </label>
              <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyNotes}
                  onChange={(e) => setOnlyNotes(e.target.checked)}
                />
                <span>Has notes</span>
              </label>
              <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyIssues}
                  onChange={(e) => setOnlyIssues(e.target.checked)}
                />
                <span>Has issues</span>
              </label>
              <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyTodo}
                  onChange={(e) => setOnlyTodo(e.target.checked)}
                />
                <span>Has to-do</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Auto-built 24 apps list */}
      {filteredApps.length === 0 ? (
        <div className="p-6 rounded-xl bg-white/[0.02] border border-white/10 text-center text-xs text-slate-400">
          No SLH apps match your search or filters.
        </div>
      ) : groupByKind ? (
        <div className="space-y-4">
          {coreApps.length > 0 && renderAppGroup(coreApps, "Core Apps")}
          {quickTools.length > 0 && renderAppGroup(quickTools, "Quick Tools")}
        </div>
      ) : (
        renderAppGroup(filteredApps)
      )}

      {/* Inline Editor Modal for any Main App or Sub-App */}
      {activeEditor && (
        <div
          className="fixed inset-0 z-[200] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setActiveEditor(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${activeEditor.breadcrumb}`}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#131826] border border-sky-400/40 p-4 space-y-3 text-xs text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-sky-200 break-words">
                  {activeEditor.breadcrumb}
                </h3>
                <a
                  href={activeEditor.route}
                  className="text-[11px] text-sky-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>{activeEditor.route}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => setActiveEditor(null)}
                aria-label="Close editor"
                className="p-1 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Status</span>
                <select
                  value={getStatus(activeEditor.id, activeEditor.defaultStatus)}
                  onChange={(e) => updateField(activeEditor.id, { status: e.target.value })}
                  className="w-full h-8 px-2 rounded-lg border border-white/15 text-xs"
                >
                  <option value="Stable">Stable</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Needs Work">Needs Work</option>
                  <option value="Planned">Planned</option>
                  <option value="Retired">Retired</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Platform</span>
                <input
                  type="text"
                  value={edits[activeEditor.id]?.platform || ""}
                  onChange={(e) => updateField(activeEditor.id, { platform: e.target.value })}
                  placeholder="Antigravity"
                  className="w-full h-8 px-2 rounded-lg bg-black/40 border border-white/15 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">AI Agents</span>
                <input
                  type="text"
                  value={edits[activeEditor.id]?.aiAgents || ""}
                  onChange={(e) => updateField(activeEditor.id, { aiAgents: e.target.value })}
                  placeholder="Claude, Gemini..."
                  className="w-full h-8 px-2 rounded-lg bg-black/40 border border-white/15 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Account / Keep</span>
                <input
                  type="text"
                  value={edits[activeEditor.id]?.account || ""}
                  onChange={(e) => updateField(activeEditor.id, { account: e.target.value })}
                  placeholder="Account / Keep..."
                  className="w-full h-8 px-2 rounded-lg bg-black/40 border border-white/15 text-xs text-white"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Notes</span>
              <textarea
                rows={2}
                value={edits[activeEditor.id]?.notes || ""}
                onChange={(e) => updateField(activeEditor.id, { notes: e.target.value })}
                placeholder="Notes..."
                className="w-full rounded-lg bg-black/40 border border-white/15 px-2 py-1.5 text-xs text-white"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Issues</span>
                <textarea
                  rows={2}
                  value={edits[activeEditor.id]?.issues || ""}
                  onChange={(e) => updateField(activeEditor.id, { issues: e.target.value })}
                  placeholder="Known issues..."
                  className="w-full rounded-lg bg-black/40 border border-white/15 px-2 py-1.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">To-Do</span>
                <textarea
                  rows={2}
                  value={edits[activeEditor.id]?.todo || ""}
                  onChange={(e) => updateField(activeEditor.id, { todo: e.target.value })}
                  placeholder="To-do..."
                  className="w-full rounded-lg bg-black/40 border border-white/15 px-2 py-1.5 text-xs text-white"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => clearEditsFor(activeEditor.id)}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear my edits</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveEditor(null)}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold text-white cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
