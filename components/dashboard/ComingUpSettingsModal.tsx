"use client"

import React, { useMemo } from "react"
import { Calendar, RotateCcw, X } from "lucide-react"
import {
  COMING_UP_PRESETS,
  getDefaultComingUpSettings,
  resolveComingUpWindow,
  type ComingUpGroupBy,
  type ComingUpMaxItems,
  type ComingUpSettings,
  type ComingUpSortBy,
  type ComingUpSources,
  type ComingUpUnit,
} from "@/lib/coming-up-settings"

const SOURCE_LABELS: Array<{ key: keyof ComingUpSources; label: string; tip: string }> = [
  { key: "appointments", label: "Appointments", tip: "Health Hub appointments (medications are never included)" },
  { key: "googleCalendar", label: "Google Calendar events", tip: "Cached Google Calendar events" },
  { key: "todos", label: "To-dos", tip: "Upcoming ToDo items with due dates" },
  { key: "subscriptions", label: "Subscriptions & bills", tip: "Upcoming renewals and bills" },
  { key: "vehicles", label: "Vehicle reg. / maintenance", tip: "Upcoming vehicle dates" },
  { key: "home", label: "Home reminders & warranties", tip: "Home maintenance and 30-day warranty warnings" },
  { key: "labFollowUps", label: "Lab follow-ups", tip: "Follow-up reminders from lab results" },
  { key: "birthdaysOther", label: "Birthdays / other", tip: "Other dated calendar events" },
]

/**
 * Shared Coming up controls used by BOTH the Coming Up Settings popup
 * and the collapsible "Coming up" section in Dashboard Settings.
 */
export function ComingUpSettingsFields({
  settings,
  onChange,
}: {
  settings: ComingUpSettings
  onChange: (next: ComingUpSettings) => void
}) {
  const preview = useMemo(() => resolveComingUpWindow(settings), [settings])

  return (
    <div className="space-y-4 text-xs text-white">
      {/* Time Range */}
      <div className="space-y-2">
        <div className="font-bold text-slate-300 uppercase text-[10px]">Time range</div>
        <div className="flex flex-wrap gap-1.5">
          {COMING_UP_PRESETS.map((p) => {
            const active =
              settings.mode === p.mode &&
              (p.mode !== "rolling" || (settings.amount === p.amount && settings.unit === p.unit))
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onChange({ ...settings, mode: p.mode, amount: p.amount, unit: p.unit })}
                title={`Show items for ${p.label.toLowerCase()}`}
                aria-label={`Set window to ${p.label}`}
                className={`px-2.5 py-1.5 rounded-lg border font-bold cursor-pointer ${
                  active
                    ? "bg-blue-600 border-blue-500 text-white"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <input
            type="number"
            min={1}
            max={365}
            value={settings.amount}
            title="Number of days, weeks, or months to look ahead"
            aria-label="Time range amount"
            onChange={(e) =>
              onChange({
                ...settings,
                mode: "rolling",
                amount: Math.max(1, Math.min(365, Number(e.target.value || 1))),
              })
            }
            className="w-20 h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
          />
          <select
            value={settings.unit}
            title="Unit for the rolling window"
            aria-label="Time range unit"
            onChange={(e) =>
              onChange({ ...settings, mode: "rolling", unit: e.target.value as ComingUpUnit })
            }
            className="h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
          >
            <option value="days">Days</option>
            <option value="weeks">Weeks</option>
            <option value="months">Months</option>
          </select>
          <span className="text-[11px] text-cyan-300 font-semibold truncate">
            Showing items through {preview.endDateFormatted}
          </span>
        </div>
      </div>

      {/* Sources */}
      <div className="space-y-1.5">
        <div className="font-bold text-slate-300 uppercase text-[10px]">Sources (medications excluded)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {SOURCE_LABELS.map((s) => (
            <label
              key={s.key}
              title={s.tip}
              className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={settings.sources[s.key]}
                aria-label={`Include ${s.label}`}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    sources: { ...settings.sources, [s.key]: e.target.checked },
                  })
                }
                className="accent-blue-500"
              />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Display & Smart Options */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block font-bold text-slate-400 mb-1">Max items shown</label>
          <select
            value={String(settings.maxItems)}
            title="Maximum number of rows before +N more"
            aria-label="Max items shown"
            onChange={(e) =>
              onChange({
                ...settings,
                maxItems: e.target.value === "all" ? "all" : (Number(e.target.value) as ComingUpMaxItems),
              })
            }
            className="w-full h-9 px-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
          >
            <option value="3">3</option>
            <option value="5">5</option>
            <option value="8">8</option>
            <option value="10">10</option>
            <option value="all">All</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-400 mb-1">Group by</label>
          <select
            value={settings.groupBy}
            title="Group Coming up rows by day or source type"
            aria-label="Group Coming up items"
            onChange={(e) => onChange({ ...settings, groupBy: e.target.value as ComingUpGroupBy })}
            className="w-full h-9 px-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
          >
            <option value="none">None</option>
            <option value="day">Day</option>
            <option value="type">Type</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-400 mb-1">Sort</label>
          <select
            value={settings.sortBy}
            title="Sort Coming up items soonest first or grouped by type"
            aria-label="Sort Coming up items"
            onChange={(e) => onChange({ ...settings, sortBy: e.target.value as ComingUpSortBy })}
            className="w-full h-9 px-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
          >
            <option value="soonest">Soonest first</option>
            <option value="type_then_date">Type then date</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {[
          { key: "showRelativeDays", label: 'Show relative days ("in 5d")' },
          { key: "includeToday", label: "Include items already in Today" },
          { key: "includeAllDay", label: "Include all-day items" },
          { key: "highlight48h", label: "Highlight items within 48h (amber)" },
          { key: "pinAppointments", label: "Pin appointments to top" },
        ].map((opt) => (
          <label
            key={opt.key}
            title={opt.label}
            className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={Boolean((settings as any)[opt.key])}
              aria-label={opt.label}
              onChange={(e) => onChange({ ...settings, [opt.key]: e.target.checked })}
              className="accent-blue-500"
            />
            <span>{opt.label}</span>
          </label>
        ))}
        <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800" title="Auto-expands the rolling window if fewer than this many items are found (0 disables)">
          <span>Auto-expand if &lt;</span>
          <input
            type="number"
            min={0}
            max={10}
            value={settings.autoExpandMinItems}
            aria-label="Auto-expand minimum items"
            onChange={(e) =>
              onChange({ ...settings, autoExpandMinItems: Math.max(0, Math.min(10, Number(e.target.value || 0))) })
            }
            className="w-12 h-7 px-1.5 rounded bg-slate-950 border border-slate-700 text-center text-white"
          />
        </label>
      </div>

      <div className="flex justify-start">
        <button
          type="button"
          onClick={() => onChange(getDefaultComingUpSettings())}
          aria-label="Reset Coming up settings to defaults"
          className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
        </button>
      </div>
    </div>
  )
}

export function ComingUpSettingsModal({
  settings,
  onChange,
  onClose,
}: {
  settings: ComingUpSettings
  onChange: (next: ComingUpSettings) => void
  onClose: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl p-5 space-y-4 text-white text-xs"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Coming up settings"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <h3 className="text-sm font-black flex items-center gap-2">
            <Calendar className="h-4 w-4 text-cyan-400" />
            <span>Coming up Settings</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Coming up settings"
            className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ComingUpSettingsFields settings={settings} onChange={onChange} />

        <div className="flex justify-end pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
