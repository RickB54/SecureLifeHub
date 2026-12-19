"use client"

import React, { useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronRight, Download, HelpCircle, RotateCcw, Search, Upload } from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { InsightsHelpPanel, type InsightsHelpSectionId } from "@/components/dashboard/InsightsHelpPanel"
import {
  INSIGHTS_PREFS_EVENT,
  INSIGHTS_REGISTRY,
  exportInsightsLayoutJson,
  formatAsOfRelative,
  getDefaultInsightsPrefs,
  importInsightsLayoutJson,
  loadInsightsPrefs,
  readInsightSnapshot,
  saveInsightsPrefs,
  type InsightAppPrivacyPref,
  type InsightPalette,
  type InsightsGlobalPrefs,
} from "@/lib/insights-registry"
import { loadInsightWidgets, saveInsightWidgets } from "@/lib/insights-widgets"

type AppFilter = "all" | "enabled" | "disabled" | "health" | "money" | "home" | "work"

function matchesCategory(appId: string, filter: AppFilter): boolean {
  if (filter === "all") return true
  if (filter === "health") return appId.startsWith("health_") || appId === "gdft"
  if (filter === "money") return ["budget", "subscriptions", "financial_cards", "social_security"].includes(appId)
  if (filter === "home") return ["home_automation", "vehicles", "travel"].includes(appId)
  if (filter === "work") return ["dev_journal", "ag_tracker", "secure_database", "todo", "goals", "calendar"].includes(appId)
  return true
}

export function InsightsSettingsSection({
  onOpenFullHelp,
}: {
  onOpenFullHelp?: (topic?: string) => void
} = {}) {
  const [prefs, setPrefs] = useState<InsightsGlobalPrefs>(() => getDefaultInsightsPrefs())
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<AppFilter>("all")
  const [sortBy, setSortBy] = useState<"az" | "metrics">("az")
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [disabledMetrics, setDisabledMetrics] = useState<Record<string, boolean>>({})
  const [helpOpen, setHelpOpen] = useState(false)
  const [helpSection, setHelpSection] = useState<InsightsHelpSectionId>("per-app-options")

  const openInsightsHelp = (section: InsightsHelpSectionId) => {
    setHelpSection(section)
    setHelpOpen(true)
  }

  useEffect(() => {
    setPrefs(loadInsightsPrefs())
    try {
      const dm = localStorage.getItem("slh_insights_disabled_metrics_v1")
      if (dm) setDisabledMetrics(JSON.parse(dm))
    } catch {}
    const onChanged = (e: Event) => {
      const d = (e as CustomEvent<InsightsGlobalPrefs>).detail
      if (d) setPrefs(d)
    }
    window.addEventListener(INSIGHTS_PREFS_EVENT, onChanged)
    return () => window.removeEventListener(INSIGHTS_PREFS_EVENT, onChanged)
  }, [])

  const update = (next: InsightsGlobalPrefs) => {
    setPrefs(next)
    saveInsightsPrefs(next)
  }

  const toggleMetric = (appId: string, metricId: string) => {
    const key = `${appId}:${metricId}`
    const next = { ...disabledMetrics, [key]: !disabledMetrics[key] }
    setDisabledMetrics(next)
    try {
      localStorage.setItem("slh_insights_disabled_metrics_v1", JSON.stringify(next))
    } catch {}
  }

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    return INSIGHTS_REGISTRY.filter((app) => !app.adminOnly)
      .filter((app) => {
        const isEnabled = prefs.enabledByApp[app.id] !== false
        if (filter === "enabled" && !isEnabled) return false
        if (filter === "disabled" && isEnabled) return false
        if (!matchesCategory(app.id, filter)) return false
        if (q) {
          const hay = `${app.name} ${app.metrics.map((m) => m.label).join(" ")}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) =>
        sortBy === "metrics" ? b.metrics.length - a.metrics.length : a.name.localeCompare(b.name)
      )
  }, [prefs.enabledByApp, search, filter, sortBy])

  const handleExport = () => {
    const raw = exportInsightsLayoutJson(loadInsightWidgets() as any)
    const blob = new Blob([raw], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "slh-insights-layout.json"
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Insights layout exported (layout only, no data)")
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const imported = importInsightsLayoutJson(await file.text())
    if (!imported) {
      toast.error("Invalid Insights layout JSON file.")
      return
    }
    saveInsightWidgets(
      imported.map((w) => ({
        id: w.id,
        title: w.title,
        source: w.appId as any,
        metric: w.metricId,
        style: w.style === "sparkline" ? "line" : w.style,
        range: w.range,
        size: w.size,
      }))
    )
    toast.success(`Imported ${imported.length} widget(s)`)
  }

  const setAllEnabled = (val: boolean) => {
    const nextMap = { ...prefs.enabledByApp }
    for (const app of INSIGHTS_REGISTRY) {
      if (!app.adminOnly) nextMap[app.id] = val
    }
    update({ ...prefs, enabledByApp: nextMap })
  }

  return (
    <div className="space-y-4 text-xs text-white">
      {/* Quick Help bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-slate-800/80">
        <span className="text-[11px] font-bold text-slate-300">Insights Settings</span>
        <div className="flex items-center gap-1.5 flex-wrap">
          <HealthTooltip content="Help for per-app Insights options.">
            <button
              type="button"
              data-testid="insights-help-per-app-btn"
              onClick={() => openInsightsHelp("per-app-options")}
              aria-label="Help for per-app Insights options"
              className="h-7 px-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-[11px] font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 text-blue-400" /> Per-app help
            </button>
          </HealthTooltip>
          <HealthTooltip content="Help for Coming up settings.">
            <button
              type="button"
              data-testid="insights-help-coming-up-btn"
              onClick={() => openInsightsHelp("coming-up-settings")}
              aria-label="Help for Coming up settings"
              className="h-7 px-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-[11px] font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 text-blue-400" /> Coming up help
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Global Options */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block font-bold text-slate-400 mb-1">Chart palette</label>
          <select
            value={prefs.palette}
            aria-label="Insights chart palette"
            onChange={(e) => update({ ...prefs, palette: e.target.value as InsightPalette })}
            className="w-full h-9 px-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
          >
            <option value="default">Default</option>
            <option value="colorblind">Color-blind safe</option>
            <option value="mono">Monochrome</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-400 mb-1">Default range</label>
          <select
            value={prefs.defaultRange}
            aria-label="Insights default range"
            onChange={(e) => update({ ...prefs, defaultRange: e.target.value as any })}
            className="w-full h-9 px-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
          >
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
            <option value="3m">3 months</option>
            <option value="1y">1 year</option>
            <option value="all">All</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-400 mb-1">Max widgets (1–24)</label>
          <input
            type="number"
            min={1}
            max={24}
            value={prefs.maxWidgets}
            aria-label="Maximum Insights widgets"
            onChange={(e) => update({ ...prefs, maxWidgets: Math.min(24, Math.max(1, Number(e.target.value || 12))) })}
            className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
          <input type="checkbox" checked={prefs.showAsOf} onChange={(e) => update({ ...prefs, showAsOf: e.target.checked })} className="accent-blue-500" />
          <span>Show &quot;as of&quot; times</span>
        </label>
        <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
          <input type="checkbox" checked={prefs.animations} onChange={(e) => update({ ...prefs, animations: e.target.checked })} className="accent-blue-500" />
          <span>Chart animations</span>
        </label>
        <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
          <input type="checkbox" checked={prefs.autoRefreshOnAppOpen} onChange={(e) => update({ ...prefs, autoRefreshOnAppOpen: e.target.checked })} className="accent-blue-500" />
          <span>Auto-refresh snapshots on app open</span>
        </label>
      </div>

      {/* Layout Export / Import */}
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={handleExport} className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Download className="h-3.5 w-3.5" /> Export layout JSON
        </button>
        <label className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Upload className="h-3.5 w-3.5" /> Import layout JSON
          <input type="file" accept="application/json" onChange={handleImport} className="hidden" />
        </label>
        <button type="button" onClick={() => update(getDefaultInsightsPrefs())} className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <RotateCcw className="h-3.5 w-3.5" /> Reset prefs
        </button>
      </div>

      {/* Search, Filters, Bulk Controls */}
      <div className="space-y-2 pt-2 border-t border-slate-800">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search apps or metrics..."
              aria-label="Search Insights apps"
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "az" | "metrics")}
            aria-label="Sort Insights apps"
            className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="az">Sort: A–Z</option>
            <option value="metrics">Sort: Most metrics</option>
          </select>
          <button type="button" onClick={() => setAllEnabled(true)} className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer">
            Enable all
          </button>
          <button type="button" onClick={() => setAllEnabled(false)} className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer">
            Disable all
          </button>
          <button type="button" onClick={() => setExpanded({})} className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer">
            Collapse all
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(["all", "enabled", "disabled", "health", "money", "home", "work"] as AppFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-bold capitalize shrink-0 cursor-pointer ${
                filter === f ? "bg-blue-600 border-blue-500 text-white" : "bg-slate-900 border-slate-700 text-slate-300"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Expandable Per-App List */}
      <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
        {filteredApps.map((app) => {
          const enabled = prefs.enabledByApp[app.id] !== false
          const privacy = prefs.privacyByApp[app.id] || "values"
          const isOpen = Boolean(expanded[app.id])
          const snap = readInsightSnapshot(app.id)

          return (
            <div key={app.id} className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [app.id]: !isOpen }))}
                    aria-label={isOpen ? `Collapse ${app.name}` : `Expand ${app.name}`}
                    className="p-0.5 rounded hover:bg-white/10 text-slate-400 cursor-pointer shrink-0"
                  >
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                  <input
                    type="checkbox"
                    checked={enabled}
                    aria-label={`Offer ${app.name} in Insights picker`}
                    onChange={(e) =>
                      update({ ...prefs, enabledByApp: { ...prefs.enabledByApp, [app.id]: e.target.checked } })
                    }
                    className="accent-blue-500 shrink-0"
                  />
                  <span className="font-bold truncate">{app.name}</span>
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [app.id]: !isOpen }))}
                    className="px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 text-[10px] text-slate-300 shrink-0 cursor-pointer"
                  >
                    {app.metrics.length} metrics
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-bold text-slate-400">Privacy</span>
                  <select
                    value={privacy}
                    aria-label={`${app.name} privacy level`}
                    onChange={(e) =>
                      update({
                        ...prefs,
                        privacyByApp: { ...prefs.privacyByApp, [app.id]: e.target.value as InsightAppPrivacyPref },
                      })
                    }
                    className="h-7 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white"
                  >
                    <option value="values">Show values</option>
                    <option value="counts">Counts only</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </div>
              </div>

              {isOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-800/80 bg-slate-950/50 space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>Data status: {snap ? `as of ${formatAsOfRelative(snap.asOf)}` : "not loaded yet — open app to save snapshot"}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {app.metrics.map((m) => {
                      const isOff = Boolean(disabledMetrics[`${app.id}:${m.id}`])
                      return (
                        <label
                          key={m.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={!isOff}
                              onChange={() => toggleMetric(app.id, m.id)}
                              className="accent-blue-500"
                            />
                            <span className={`truncate ${isOff ? "line-through text-slate-500" : "text-slate-200"}`}>
                              {m.label}
                            </span>
                          </span>
                          <span className="text-[9px] uppercase text-slate-500 shrink-0">{m.type}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="pt-2 border-t border-slate-800/80 text-[10px] text-slate-500 text-right">
        Insights build: d50d167
      </div>

      <InsightsHelpPanel
        open={helpOpen}
        sectionId={helpSection}
        onClose={() => setHelpOpen(false)}
        onOpenFullHelp={onOpenFullHelp}
      />
    </div>
  )
}
