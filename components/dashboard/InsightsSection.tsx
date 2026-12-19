"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  GripVertical,
  HelpCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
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
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { InsightsHelpPanel, type InsightsHelpSectionId } from "@/components/dashboard/InsightsHelpPanel"
import {
  INSIGHTS_OPEN_LS_KEY,
  MAX_INSIGHTS_WIDGETS,
  computeInsightWidgetData,
  getDefaultStarterWidgets,
  loadInsightWidgets,
  saveInsightWidgets,
  type InsightDisplayStyle,
  type InsightTimeRange,
  type InsightWidgetConfig,
  type InsightWidgetSize,
} from "@/lib/insights-widgets"
import {
  INSIGHTS_REGISTRY,
  PALETTE_COLORS,
  formatAsOfRelative,
  loadInsightsPrefs,
  readInsightSnapshot,
} from "@/lib/insights-registry"

function SortableInsightCard({
  w,
  editMode,
  records,
  hideAllDetails,
  colors,
  onResize,
  onRemove,
}: {
  w: InsightWidgetConfig
  editMode: boolean
  records: any[]
  hideAllDetails: boolean
  colors: string[]
  onResize: (id: string, next: InsightWidgetSize) => void
  onRemove: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: w.id,
    disabled: !editMode,
  })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  const data = computeInsightWidgetData(w, records, hideAllDetails)
  const snap = readInsightSnapshot(w.source)
  const sizeClass =
    w.size === "large"
      ? "sm:col-span-2 min-h-[240px]"
      : w.size === "wide"
        ? "sm:col-span-2"
        : w.size === "tall"
          ? "min-h-[220px]"
          : ""

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`p-3 rounded-xl bg-slate-950/75 border flex flex-col justify-between gap-2 min-w-0 ${sizeClass} ${
        isDragging ? "border-dashed border-blue-400 ring-2 ring-blue-500/40 z-20 opacity-90" : "border-white/10"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 min-w-0">
          {editMode && (
            <HealthTooltip content="Drag to move this widget anywhere on the grid (keyboard: arrows + Enter).">
              <button
                type="button"
                {...attributes}
                {...listeners}
                aria-label={`Drag handle for ${w.title}`}
                style={{ touchAction: "none" }}
                className="h-7 w-6 rounded hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
              >
                <GripVertical className="h-4 w-4" />
              </button>
            </HealthTooltip>
          )}
          <span className="text-[11px] font-black text-slate-200 truncate">{w.title}</span>
        </div>

        {editMode && (
          <div className="flex items-center gap-1 shrink-0">
            <HealthTooltip content="Change this widget's size (small, wide, tall, or large).">
              <select
                value={w.size}
                aria-label={`Size for ${w.title}`}
                onChange={(e) => onResize(w.id, e.target.value as InsightWidgetSize)}
                className="h-6 px-1 rounded bg-slate-800 text-[10px] font-bold text-slate-200 cursor-pointer"
              >
                <option value="small">Small</option>
                <option value="wide">Wide</option>
                <option value="tall">Tall</option>
                <option value="large">Large</option>
              </select>
            </HealthTooltip>
            <HealthTooltip content="Remove this widget from Insights.">
              <button
                type="button"
                onClick={() => onRemove(w.id)}
                aria-label={`Remove ${w.title}`}
                className="h-6 w-6 rounded bg-rose-950/60 text-rose-300 inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </HealthTooltip>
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
                  <Cell key={i} fill={colors[i % colors.length]} />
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
              <Bar dataKey="value" fill={colors[0]} radius={[4, 4, 0, 0]} />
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
            <div className="h-full" style={{ width: `${Math.min(100, data.progressPct || 0)}%`, backgroundColor: colors[0] }} />
          </div>
        </div>
      ) : (
        <div>
          <div className="text-2xl font-black text-white tabular-nums">{data.bigNumber ?? "—"}</div>
          <div className="text-[10px] text-slate-400">{data.subtitle || "Open app to load"}</div>
        </div>
      )}

      <HealthTooltip content={snap ? `Snapshot saved ${formatAsOfRelative(snap.asOf)}.` : "Open the source app once to save a local snapshot."}>
        <div className="text-[9px] text-slate-500 pt-1 border-t border-white/5 truncate">
          Data status: {snap ? `as of ${formatAsOfRelative(snap.asOf)}` : "not loaded yet — open app"}
        </div>
      </HealthTooltip>
    </div>
  )
}

export function InsightsSection({
  records,
  hideAllDetails,
  onOpenHelp,
  isAppEnabled,
}: {
  records: any[]
  hideAllDetails: boolean
  isAdmin?: boolean
  onOpenHelp?: (topic?: string) => void
  isAppEnabled?: (appId: string) => boolean
}) {
  const [open, setOpen] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [widgets, setWidgets] = useState<InsightWidgetConfig[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerSearch, setPickerSearch] = useState("")
  const [paletteColors, setPaletteColors] = useState<string[]>(PALETTE_COLORS.default)
  const [helpOpen, setHelpOpen] = useState(false)
  const [helpSection, setHelpSection] = useState<InsightsHelpSectionId>("overview")

  const openInsightsHelp = (section: InsightsHelpSectionId) => {
    setHelpSection(section)
    setHelpOpen(true)
  }

  // Guided picker state (reads ALL 25 apps from INSIGHTS_REGISTRY, NO Supabase Egress)
  const [pickAppId, setPickAppId] = useState<string>("home_automation")
  const [pickMetricId, setPickMetricId] = useState<string>("maintenance_due")
  const [pickStyle, setPickStyle] = useState<InsightDisplayStyle>("list")
  const [pickRange, setPickRange] = useState<InsightTimeRange>("30d")
  const [pickTitle, setPickTitle] = useState("")

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  useEffect(() => {
    setWidgets(loadInsightWidgets())
    const prefs = loadInsightsPrefs()
    setPaletteColors(PALETTE_COLORS[prefs.palette] || PALETTE_COLORS.default)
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

  const filteredRegistryApps = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase()
    return INSIGHTS_REGISTRY.filter((a) => !isAppEnabled || isAppEnabled(a.id)).filter((a) => !q || a.name.toLowerCase().includes(q) || a.metrics.some((m) => m.label.toLowerCase().includes(q)))
  }, [pickerSearch, isAppEnabled])

  const selectedApp = INSIGHTS_REGISTRY.find((a) => a.id === pickAppId) || INSIGHTS_REGISTRY[0]
  const selectedMetric = selectedApp?.metrics.find((m) => m.id === pickMetricId) || selectedApp?.metrics[0]

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIdx = widgets.findIndex((x) => x.id === active.id)
    const newIdx = widgets.findIndex((x) => x.id === over.id)
    if (oldIdx >= 0 && newIdx >= 0) {
      updateWidgets(arrayMove(widgets, oldIdx, newIdx))
    }
  }

  const handleAddWidget = (e: React.FormEvent) => {
    e.preventDefault()
    if (widgets.length >= MAX_INSIGHTS_WIDGETS) {
      toast.error(`Maximum of ${MAX_INSIGHTS_WIDGETS} widgets reached. Remove one first.`)
      return
    }
    const created: InsightWidgetConfig = {
      id: `w-${Date.now()}`,
      title: pickTitle.trim() || `${selectedApp.name}: ${selectedMetric.label}`,
      source: selectedApp.id as any,
      metric: selectedMetric.id,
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

  return (
    <section className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
        <HealthTooltip content="Expand or collapse your customizable Insights widgets.">
          <button
            type="button"
            onClick={toggleOpen}
            aria-expanded={open}
            aria-label={open ? "Collapse Insights" : "Expand Insights"}
            className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-indigo-300 hover:text-indigo-200 cursor-pointer"
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Insights ({widgets.length})</span>
          </button>
        </HealthTooltip>

        <div className="flex items-center gap-1.5 flex-wrap">
          <HealthTooltip content="Open the Insights help panel (Overview).">
            <button
              type="button"
              data-testid="insights-help-overview-btn"
              onClick={() => openInsightsHelp("overview")}
              aria-label="Help for Insights widgets"
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </HealthTooltip>
          {editMode && (
            <HealthTooltip content="Reset Insights back to the 4 starter widgets.">
              <button
                type="button"
                onClick={() => {
                  updateWidgets(getDefaultStarterWidgets())
                  toast.success("Insights layout reset")
                }}
                aria-label="Reset Insights layout"
                className="h-7 px-2.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Reset layout
              </button>
            </HealthTooltip>
          )}
          <div className="inline-flex items-center gap-0.5">
            <HealthTooltip content={editMode ? "Finish editing widget order and sizes." : "Drag widgets by their grip handle, resize, or remove them."}>
              <button
                type="button"
                onClick={() => {
                  setOpen(true)
                  setEditMode((v) => !v)
                }}
                aria-label={editMode ? "Done editing insights" : "Edit insights layout"}
                className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  editMode
                    ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                    : "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                <Pencil className="h-3 w-3" /> {editMode ? "Done" : "Edit insights"}
              </button>
            </HealthTooltip>
            <HealthTooltip content="Help for Edit mode (drag by the grip handle).">
              <button
                type="button"
                data-testid="insights-help-edit-btn"
                onClick={() => openInsightsHelp("edit-mode")}
                aria-label="Help for Edit insights mode"
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </HealthTooltip>
          </div>
          <HealthTooltip content="Pick any app and metric to add a new widget.">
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
          </HealthTooltip>
        </div>
      </div>

      {/* Widgets Grid (drag handles via @dnd-kit) */}
      {open && (
        <div className="p-3 pt-1 border-t border-white/5">
          {widgets.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No widgets yet. Tap <strong>Add widget</strong> to build your Insights view.
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={widgets.map((w) => w.id)} strategy={rectSortingStrategy}>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {widgets.map((w) => (
                    <SortableInsightCard
                      key={w.id}
                      w={w}
                      editMode={editMode}
                      records={records}
                      hideAllDetails={hideAllDetails}
                      colors={paletteColors}
                      onResize={(id, nextSize) => updateWidgets(widgets.map((x) => (x.id === id ? { ...x, size: nextSize } : x)))}
                      onRemove={(id) => updateWidgets(widgets.filter((x) => x.id !== id))}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      )}

      {/* ADD WIDGET GUIDED PICKER (ALL 25 Registry Apps, NO Supabase Egress) */}
      {pickerOpen && (
        <div className="fixed inset-0 z-[150] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setPickerOpen(false)}>
          <form
            onSubmit={handleAddWidget}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black">Add Insight Widget ({INSIGHTS_REGISTRY.length} apps)</h3>
                <HealthTooltip content="How to add a widget step by step.">
                  <button
                    type="button"
                    data-testid="insights-help-add-widget-btn"
                    onClick={() => openInsightsHelp("add-widget")}
                    aria-label="Help for adding a widget"
                    className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                </HealthTooltip>
              </div>
              <button type="button" onClick={() => setPickerOpen(false)} aria-label="Close widget picker" className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search apps or metrics..."
                aria-label="Search Insights apps"
                className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-400 mb-1">1. Source app ({filteredRegistryApps.length})</label>
              <select
                value={selectedApp?.id || ""}
                aria-label="Select source app"
                onChange={(e) => {
                  const sid = e.target.value
                  setPickAppId(sid)
                  const app = INSIGHTS_REGISTRY.find((a) => a.id === sid)
                  if (app?.metrics[0]) setPickMetricId(app.metrics[0].id)
                }}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              >
                {filteredRegistryApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.metrics.length} metrics)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-400 mb-1">2. Metric</label>
              <select
                value={selectedMetric?.id || ""}
                aria-label="Select metric"
                onChange={(e) => setPickMetricId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              >
                {(selectedApp?.metrics || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-slate-400 mb-1">3. Style</label>
                <select
                  value={pickStyle}
                  aria-label="Select widget style"
                  onChange={(e) => setPickStyle(e.target.value as InsightDisplayStyle)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="number">Big number</option>
                  <option value="progress">Progress bar</option>
                  <option value="list">List</option>
                  <option value="table">Mini table</option>
                  <option value="bar">Bar chart</option>
                  <option value="donut">Donut chart</option>
                  <option value="badges">Status badges</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">4. Range</label>
                <select
                  value={pickRange}
                  aria-label="Select widget time range"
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
                aria-label="Optional widget title"
                placeholder={`${selectedApp?.name}: ${selectedMetric?.label}`}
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

      <InsightsHelpPanel
        open={helpOpen}
        sectionId={helpSection}
        onClose={() => setHelpOpen(false)}
        onOpenFullHelp={onOpenHelp}
      />
    </section>
  )
}
