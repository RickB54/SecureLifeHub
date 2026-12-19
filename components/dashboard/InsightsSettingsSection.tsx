"use client"

import React, { useEffect, useState } from "react"
import { Download, RotateCcw, Upload } from "lucide-react"
import { toast } from "sonner"
import {
  INSIGHTS_PREFS_EVENT,
  INSIGHTS_REGISTRY,
  exportInsightsLayoutJson,
  getDefaultInsightsPrefs,
  importInsightsLayoutJson,
  loadInsightsPrefs,
  saveInsightsPrefs,
  type InsightAppPrivacyPref,
  type InsightPalette,
  type InsightsGlobalPrefs,
} from "@/lib/insights-registry"
import { loadInsightWidgets, saveInsightWidgets } from "@/lib/insights-widgets"

export function InsightsSettingsSection() {
  const [prefs, setPrefs] = useState<InsightsGlobalPrefs>(() => getDefaultInsightsPrefs())

  useEffect(() => {
    setPrefs(loadInsightsPrefs())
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

  return (
    <div className="space-y-4 text-xs text-white">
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

      {/* Per-App Catalog & Privacy */}
      <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
        <div className="font-bold text-slate-400 uppercase text-[10px]">
          All Apps in Insights Registry ({INSIGHTS_REGISTRY.length})
        </div>
        {INSIGHTS_REGISTRY.map((app) => {
          const enabled = prefs.enabledByApp[app.id] !== false
          const privacy = prefs.privacyByApp[app.id] || "values"
          return (
            <div key={app.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800">
              <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  aria-label={`Offer ${app.name} in Insights picker`}
                  onChange={(e) =>
                    update({ ...prefs, enabledByApp: { ...prefs.enabledByApp, [app.id]: e.target.checked } })
                  }
                  className="accent-blue-500"
                />
                <span className="font-bold truncate">{app.name}</span>
                <span className="text-[10px] text-slate-500 shrink-0">{app.metrics.length} metrics</span>
              </label>
              <select
                value={privacy}
                aria-label={`${app.name} privacy level`}
                onChange={(e) =>
                  update({
                    ...prefs,
                    privacyByApp: { ...prefs.privacyByApp, [app.id]: e.target.value as InsightAppPrivacyPref },
                  })
                }
                className="h-7 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white shrink-0"
              >
                <option value="values">Show values</option>
                <option value="counts">Counts only</option>
                <option value="hidden">Hidden</option>
              </select>
            </div>
          )
        })}
      </div>
    </div>
  )
}
