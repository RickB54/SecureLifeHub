"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react"
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
import { toast } from "sonner"
import { formatAsOfRelative, readInsightSnapshot } from "@/lib/insights-registry"
import {
  INSIGHTS_CATALOG,
  INSIGHTS_OPEN_LS_KEY,
  MAX_INSIGHTS_WIDGETS,
  computeInsightWidgetData,
  loadInsightWidgets,
  saveInsightWidgets,
  type InsightDisplayStyle,
  type InsightSourceId,
  type InsightTimeRange,
  type InsightWidgetConfig,
  type InsightWidgetSize,
} from "@/lib/insights-widgets"

const CHART_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#f43f5e"]

export function InsightsSection({
  records,
  hideAllDetails,
  isAdmin = false,
  onOpenHelp,
}: {
  records: any[]
  hideAllDetails: boolean
  isAdmin?: boolean
  onOpenHelp?: (topic?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [widgets, setWidgets] = useState<InsightWidgetConfig[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)

  // Guided picker state
  const [pickSource, setPickSource] = useState<InsightSourceId>("home")
  const [pickMetric, setPickMetric] = useState<string>("maintenance_due")
  const [pickStyle, setPickStyle] = useState<InsightDisplayStyle>("list")
  const [pickRange, setPickRange] = useState<InsightTimeRange>("30d")
  const [pickTitle, setPickTitle] = useState("")

  useEffect(() => {
    setWidgets(loadInsightWidgets())
    try {
      setOpen(localStorage.getItem(INSIGHTS_OPEN_LS_KEY) === "1")
    } catch {}
  }, [])

  const toggleOpen = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(INSIGHTS_OPEN_LS_KEY, next ? "1" : "0")
    } catch {}
  }

  const updateWidgets = (next: InsightWidgetConfig[]) => {
    setWidgets(next)
    saveInsightWidgets(next)
  }

  const visibleCatalog = useMemo(
    () => INSIGHTS_CATALOG.filter((s) => !s.adminOnly || isAdmin),
    [isAdmin]
  )

  const selectedSourceObj = visibleCatalog.find((s) => s.id === pickSource) || visibleCatalog[0]
  const selectedMetricObj =
    selectedSourceObj?.metrics.find((m) => m.id === pickMetric) || selectedSourceObj?.metrics[0]

  const handleAddWidget = (e: React.FormEvent) => {
    e.preventDefault()
    if (widgets.length >= MAX_INSIGHTS_WIDGETS) {
      toast.error(`Maximum of ${MAX_INSIGHTS_WIDGETS} widgets reached. Remove one first.`)
      return
    }
    const created: InsightWidgetConfig = {
      id: `w-${Date.now()}`,
      title: pickTitle.trim() || `${selectedSourceObj.label}: ${selectedMetricObj.label}`,
      source: selectedSourceObj.id,
      metric: selectedMetricObj.id,
      style: pickStyle,
      range: pickRange,
      size: "small",
    }
    updateWidgets([...widgets, created])
    setPickerOpen(false)
    setPickTitle("")
    setOpen(true)
    toast.success("Widget added")
  }

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= widgets.length) return
    const next = [...widgets]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    updateWidgets(next)
  }

  const resizeWidget = (id: string) => {
    const cycle: Record<InsightWidgetSize, InsightWidgetSize> = {
      small: "wide",
      wide: "tall",
      tall: "small",
    }
    updateWidgets(widgets.map((w) => (w.id === id ? { ...w, size: cycle[w.size] } : w)))
  }

  return (
    <section className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-indigo-300 hover:text-indigo-200 cursor-pointer"
        >
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <BarChart3 className="h-3.5 w-3.5" />
          <span>Insights ({widgets.length})</span>
        </button>

        <div className="flex items-center gap-1.5">
          {onOpenHelp && (
            <button
              type="button"
              onClick={() => onOpenHelp("dashboard-insights:insights-overview")}
              aria-label="Help for Insights widgets"
              title="Insights overview"
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(true)
              setEditMode((v) => !v)
            }}
            aria-label="Edit insights layout"
            className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
              editMode
                ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                : "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
            }`}
          >
            <Pencil className="h-3 w-3" /> {editMode ? "Done" : "Edit insights"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (widgets.length >= MAX_INSIGHTS_WIDGETS) {
                toast.error(`Maximum of ${MAX_INSIGHTS_WIDGETS} widgets reached.`)
                return
              }
              setPickerOpen(true)
            }}
            aria-label="Add insight widget"
            className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-[11px] font-black text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-3 w-3" /> Add widget
          </button>
        </div>
      </div>

      {/* Widgets Grid (only rendered when expanded!) */}
      {open && (
        <div className="p-3 pt-1 border-t border-white/5">
          {widgets.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No widgets yet. Tap <strong>Add widget</strong> to build your Insights view.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {widgets.map((w, idx) => {
                const data = computeInsightWidgetData(w, records, hideAllDetails)
                const sizeClass =
                  w.size === "wide"
                    ? "sm:col-span-2"
                    : w.size === "tall"
                      ? "min-h-[220px]"
                      : ""
                return (
                  <div
                    key={w.id}
                    className={`p-3 rounded-xl bg-slate-950/75 border border-white/10 flex flex-col justify-between gap-2 min-w-0 ${sizeClass}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-black text-slate-200 truncate">{w.title}</span>
                      {editMode && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button type="button" onClick={() => moveWidget(idx, -1)} disabled={idx === 0} aria-label="Move left" className="h-6 w-6 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                            <ArrowLeft className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => moveWidget(idx, 1)} disabled={idx === widgets.length - 1} aria-label="Move right" className="h-6 w-6 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => resizeWidget(w.id)} aria-label="Resize widget" className="h-6 px-1.5 rounded bg-slate-800 text-[9px] font-bold uppercase cursor-pointer">
                            {w.size}
                          </button>
                          <button type="button" onClick={() => updateWidgets(widgets.filter((x) => x.id !== w.id))} aria-label={`Remove ${w.title}`} className="h-6 w-6 rounded bg-rose-950/60 text-rose-300 inline-flex items-center justify-center cursor-pointer">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {data.hidden ? (
                      <div className="text-sm font-bold text-slate-500 py-3">Hidden</div>
                    ) : w.style === "donut" && data.series && data.series.length > 0 ? (
                      <div className="h-32 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={data.series} dataKey="value" nameKey="name" innerRadius={28} outerRadius={48}>
                              {data.series.map((_, i) => (
                                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                              ))}
                            </Pie>
                            <RechartsTooltip />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    ) : w.style === "bar" && data.series && data.series.length > 0 ? (
                      <div className="h-32 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.series}>
                            <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                            <YAxis hide />
                            <RechartsTooltip />
                            <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (w.style === "list" || w.style === "table" || w.style === "badges") && data.rows && data.rows.length > 0 ? (
                      <div className="space-y-1 text-[11px]">
                        {data.rows.slice(0, w.style === "table" ? 8 : 4).map((r, i) => (
                          <div key={i} className="flex items-center justify-between gap-2">
                            <span className="text-slate-300 truncate">{r.label}</span>
                            <span
                              className={`font-bold shrink-0 ${
                                r.tone === "danger" ? "text-rose-300" : r.tone === "warn" ? "text-amber-300" : "text-slate-400"
                              }`}
                            >
                              {r.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : w.style === "progress" ? (
                      <div className="space-y-1.5 py-1">
                        <div className="text-xl font-black text-white">{data.bigNumber ?? "—"}</div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, data.progressPct || 0)}%` }} />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="text-2xl font-black text-white tabular-nums">{data.bigNumber ?? 0}</div>
                        <div className="text-[10px] text-slate-400">{data.subtitle || "No data yet"}</div>
                      </div>
                    )}
                    {(() => {
                      const snap = readInsightSnapshot(w.source)
                      return (
                        <div className="text-[9px] text-slate-500 pt-1 border-t border-white/5 truncate">
                          Data status: {snap ? `as of ${formatAsOfRelative(snap.asOf)}` : "not loaded yet — open app"}
                        </div>
                      )
                    })()}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ADD WIDGET GUIDED PICKER */}
      {pickerOpen && (
        <div className="fixed inset-0 z-[150] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setPickerOpen(false)}>
          <form
            onSubmit={handleAddWidget}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black">Add Insight Widget</h3>
                {onOpenHelp && (
                  <button
                    type="button"
                    onClick={() => onOpenHelp("dashboard-insights:insights-add-widget")}
                    aria-label="Help for adding a widget"
                    title="How to add a widget"
                    className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button type="button" onClick={() => setPickerOpen(false)} aria-label="Close widget picker" className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block font-bold text-slate-400 mb-1">1. Source app</label>
              <select
                value={pickSource}
                onChange={(e) => {
                  const sid = e.target.value as InsightSourceId
                  setPickSource(sid)
                  const src = visibleCatalog.find((s) => s.id === sid)
                  if (src?.metrics[0]) {
                    setPickMetric(src.metrics[0].id)
                    setPickStyle(src.metrics[0].defaultStyle)
                  }
                }}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              >
                {visibleCatalog.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-400 mb-1">2. Metric</label>
              <select
                value={selectedMetricObj?.id || ""}
                onChange={(e) => {
                  setPickMetric(e.target.value)
                  const m = selectedSourceObj?.metrics.find((x) => x.id === e.target.value)
                  if (m) setPickStyle(m.defaultStyle)
                }}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              >
                {(selectedSourceObj?.metrics || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-slate-400 mb-1">3. Style</label>
                <select
                  value={pickStyle}
                  onChange={(e) => setPickStyle(e.target.value as InsightDisplayStyle)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                >
                  {(selectedMetricObj?.allowedStyles || ["number"]).map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">4. Range</label>
                <select
                  value={pickRange}
                  onChange={(e) => setPickRange(e.target.value as InsightTimeRange)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                  <option value="3m">3 months</option>
                  <option value="1y">1 year</option>
                  <option value="all">All</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-400 mb-1">Title (optional)</label>
              <input
                value={pickTitle}
                onChange={(e) => setPickTitle(e.target.value)}
                placeholder={`${selectedSourceObj?.label}: ${selectedMetricObj?.label}`}
                className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setPickerOpen(false)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="h-9 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 font-black cursor-pointer">
                Add Widget
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
