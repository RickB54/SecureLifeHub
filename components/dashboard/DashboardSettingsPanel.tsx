"use client"

import React from "react"
import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw } from "lucide-react"
import {
  DASHBOARD_TILE_LABELS,
  getDefaultDashboardSettings,
  SENSITIVE_TILE_IDS,
  useDashboardSettings,
  type DashboardTileId,
} from "@/lib/dashboard-settings"

export function DashboardSettingsPanel({ userId }: { userId?: string | null }) {
  const { settings, updateSettings } = useDashboardSettings(userId)
  const hiddenSet = new Set(settings.hiddenTiles)

  const moveTile = (kind: "nativeOrder" | "externalOrder", idx: number, dir: -1 | 1) => {
    updateSettings((prev) => {
      const list = [...prev[kind]] as any[]
      const target = idx + dir
      if (target < 0 || target >= list.length) return prev
      const [moved] = list.splice(idx, 1)
      list.splice(target, 0, moved)
      return { ...prev, [kind]: list }
    })
  }

  const toggleHidden = (id: DashboardTileId) => {
    updateSettings((prev) => ({
      ...prev,
      hiddenTiles: prev.hiddenTiles.includes(id)
        ? prev.hiddenTiles.filter((x) => x !== id)
        : [...prev.hiddenTiles, id],
    }))
  }

  const renderTileList = (kind: "nativeOrder" | "externalOrder", title: string) => (
    <div className="space-y-1.5">
      <div className="text-xs font-black uppercase tracking-wider text-blue-300">{title}</div>
      {settings[kind].map((id, idx) => {
        const isHidden = hiddenSet.has(id)
        return (
          <div key={id} className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className={isHidden ? "line-through text-slate-500" : "font-semibold text-white"}>
              {DASHBOARD_TILE_LABELS[id]}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveTile(kind, idx, -1)}
                className="h-8 w-8 rounded-lg bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                aria-label={`Move ${DASHBOARD_TILE_LABELS[id]} up`}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === settings[kind].length - 1}
                onClick={() => moveTile(kind, idx, 1)}
                className="h-8 w-8 rounded-lg bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                aria-label={`Move ${DASHBOARD_TILE_LABELS[id]} down`}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => toggleHidden(id)}
                className="h-8 px-2 rounded-lg bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                {isHidden ? <EyeOff className="h-3.5 w-3.5 text-amber-300" /> : <Eye className="h-3.5 w-3.5 text-slate-200" />}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
          <span className="font-semibold text-white">Compact tiles (header, badge &amp; number only)</span>
          <input
            type="checkbox"
            checked={settings.compactTiles}
            onChange={(e) => updateSettings((p) => ({ ...p, compactTiles: e.target.checked }))}
            className="h-4 w-4 accent-blue-500"
          />
        </label>
        <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
          <span className="font-semibold text-white">Remember section collapse state</span>
          <input
            type="checkbox"
            checked={settings.rememberCollapse}
            onChange={(e) => updateSettings((p) => ({ ...p, rememberCollapse: e.target.checked }))}
            className="h-4 w-4 accent-blue-500"
          />
        </label>
        <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
          <span className="font-semibold text-white">Native Apps section open by default</span>
          <input
            type="checkbox"
            checked={settings.defaultNativeOpen}
            onChange={(e) => updateSettings((p) => ({ ...p, defaultNativeOpen: e.target.checked }))}
            className="h-4 w-4 accent-blue-500"
          />
        </label>
        <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
          <span className="font-semibold text-white">External Apps section open by default</span>
          <input
            type="checkbox"
            checked={settings.defaultExternalOpen}
            onChange={(e) => updateSettings((p) => ({ ...p, defaultExternalOpen: e.target.checked }))}
            className="h-4 w-4 accent-blue-500"
          />
        </label>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
          <label className="font-semibold text-white block">Favorites bar style</label>
          <select
            value={settings.favoritesStyle}
            onChange={(e) => updateSettings((p) => ({ ...p, favoritesStyle: e.target.value as any }))}
            className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
          >
            <option value="auto">Auto (icon-only if over 2 rows)</option>
            <option value="names">Always show names</option>
            <option value="icons">Always icon-only</option>
          </select>
        </div>
        <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
          <span className="font-semibold text-white">Include sensitive apps in Recents Log</span>
          <input
            type="checkbox"
            checked={settings.includeSensitiveInRecents}
            onChange={(e) => updateSettings((p) => ({ ...p, includeSensitiveInRecents: e.target.checked }))}
            className="h-4 w-4 accent-amber-500"
          />
        </label>
      </div>

      {/* Privacy Controls */}
      <div className="p-3 rounded-2xl bg-slate-950/90 border border-amber-500/30 space-y-2">
        <div className="font-black text-amber-300">Dashboard Privacy (Phone-Safe Defaults)</div>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-slate-200">Show amounts on tiles (default OFF)</span>
          <input
            type="checkbox"
            checked={settings.showAmounts}
            onChange={(e) => updateSettings((p) => ({ ...p, showAmounts: e.target.checked }))}
            className="h-4 w-4 accent-amber-500"
          />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
          {SENSITIVE_TILE_IDS.map((sid) => (
            <label key={sid} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
              <span className="text-slate-300">Show details: {DASHBOARD_TILE_LABELS[sid]}</span>
              <input
                type="checkbox"
                checked={Boolean(settings.sensitiveDetails[sid])}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    sensitiveDetails: { ...p.sensitiveDetails, [sid]: e.target.checked },
                  }))
                }
                className="h-4 w-4 accent-amber-500"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {renderTileList("nativeOrder", "Native Apps (Global Header)")}
        {renderTileList("externalOrder", "External Apps (Standalone Header)")}
      </div>

      <button
        type="button"
        onClick={() => {
          if (window.confirm("Reset dashboard layout & privacy settings to defaults? Your data is untouched.")) {
            updateSettings(() => getDefaultDashboardSettings())
          }
        }}
        className="min-h-[40px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="h-4 w-4" /> Reset Dashboard Layout
      </button>
    </div>
  )
}
