"use client"

import React, { useState, useRef } from "react"
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { SS_CATEGORY_DEFS, SS_ROUTE_MAP } from "@/lib/social-security-routes"
import {
  DEFAULT_SS_DASHBOARD_SECTIONS,
  getDefaultSocialSecuritySettings,
  getSSPinLockEnabled,
  sanitizeSocialSecuritySettings,
  setSSPinLockEnabled,
  type SocialSecuritySettings,
  useSocialSecuritySettings,
} from "@/lib/social-security-settings"
import type { SSPageId } from "@/lib/social-security-types"

interface SocialSecuritySettingsViewProps {
  userId?: string | null
  currentPageId: SSPageId
  onNavigatePage?: (id: SSPageId) => void
  onClose?: () => void
}

export function SocialSecuritySettingsView({
  userId,
  currentPageId,
  onNavigatePage,
}: SocialSecuritySettingsViewProps) {
  const { settings, updateSettings } = useSocialSecuritySettings(userId)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [newCatName, setNewCatName] = useState("")
  const [dragPageId, setDragPageId] = useState<string | null>(null)
  const [pinEnabled, setPinEnabled] = useState<boolean>(() => getSSPinLockEnabled())
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const [openSec, setOpenSec] = useState<Record<string, boolean>>({
    pages: true,
    display: true,
    startup: true,
    dashboard: false,
    reminders: false,
    backup: false,
  })
  const allOpen = Object.values(openSec).every(Boolean)
  const toggleAllSec = () => {
    const next = !allOpen
    setOpenSec({ pages: next, display: next, startup: next, dashboard: next, reminders: next, backup: next })
  }

  const notify = (msg: string) => {
    setStatusMsg(msg)
    setTimeout(() => setStatusMsg(null), 2600)
  }

  const apply = (updater: (p: SocialSecuritySettings) => SocialSecuritySettings, msg?: string) => {
    updateSettings(updater)
    if (msg) notify(msg)
  }

  const allCategories = [
    ...SS_CATEGORY_DEFS.map((c) => ({ id: c.id as string, label: c.label, isCustom: false })),
    ...settings.customCategories.map((c) => ({ id: c.id, label: c.label, isCustom: true })),
  ]

  const movePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= settings.pages.length) return
    apply((prev) => {
      const next = [...prev.pages]
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return { ...prev, pages: next }
    }, "Page order updated")
  }

  const handleDropPage = (targetId: string) => {
    if (!dragPageId || dragPageId === targetId) return
    apply((prev) => {
      const from = prev.pages.findIndex((p) => p.id === dragPageId)
      const to = prev.pages.findIndex((p) => p.id === targetId)
      if (from < 0 || to < 0) return prev
      const next = [...prev.pages]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return { ...prev, pages: next }
    }, "Page order updated")
    setDragPageId(null)
  }

  const moveDashSec = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= settings.dashboard.sections.length) return
    apply((prev) => {
      const next = [...prev.dashboard.sections]
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return { ...prev, dashboard: { ...prev.dashboard, sections: next } }
    }, "Dashboard order updated")
  }

  const handleAddCategory = () => {
    const label = newCatName.trim()
    if (!label) return
    const id = `custom-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`
    apply(
      (p) => ({ ...p, customCategories: [...p.customCategories, { id, label }] }),
      `Added group "${label}"`
    )
    setNewCatName("")
  }

  const handleDeleteCategory = (catId: string) => {
    apply((p) => ({
      ...p,
      customCategories: p.customCategories.filter((c) => c.id !== catId),
      pages: p.pages.map((pg) => {
        if (pg.categoryId !== catId) return pg
        const def = SS_ROUTE_MAP.find((r) => r.id === pg.id)
        return { ...pg, categoryId: def?.categoryId || "tools" }
      }),
    }), "Removed custom group")
  }

  const handleExportSettings = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `social-security-settings-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    notify("Settings exported")
  }

  const handleImportSettings = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"))
        const clean = sanitizeSocialSecuritySettings(parsed)
        apply(() => clean, "Settings imported")
      } catch {
        notify("Could not read settings JSON")
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  const togglePinLock = (enabled: boolean) => {
    setPinEnabled(enabled)
    setSSPinLockEnabled(enabled)
    notify(enabled ? "PIN lock enabled (re-locks on Exit)" : "PIN lock disabled")
  }

  const SectionCard = ({
    id,
    title,
    subtitle,
    children,
  }: {
    id: string
    title: string
    subtitle?: string
    children: React.ReactNode
  }) => (
    <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpenSec((p) => ({ ...p, [id]: !p[id] }))}
        className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] cursor-pointer"
      >
        <div>
          <div className="text-sm font-bold text-white">{title}</div>
          {subtitle && <div className="text-[11px] text-slate-400">{subtitle}</div>}
        </div>
        <span className="text-xs text-slate-400 font-semibold">{openSec[id] ? "Hide" : "Show"}</span>
      </button>
      {openSec[id] && <div className="px-4 pb-4 pt-1 border-t border-slate-800/80 space-y-3">{children}</div>}
    </div>
  )

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-black text-white">Social Security Settings</h2>
          <p className="text-xs text-slate-400">
            Changes apply immediately and sync automatically. Hiding a page never deletes your data.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {statusMsg && (
            <span className="text-xs font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
              {statusMsg}
            </span>
          )}
          <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAllSec} />
        </div>
      </div>

      {/* 1. PAGES & NAVIGATION */}
      <SectionCard
        id="pages"
        title="Pages, Groups & Live Menu Preview"
        subtitle="Show/hide pages, drag or tap arrows to reorder, move between groups, or add custom groups"
      >
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="New custom group name..."
            className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <HealthTooltip content="Create a custom menu group and assign pages to it">
            <button
              type="button"
              onClick={handleAddCategory}
              className="h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Group
            </button>
          </HealthTooltip>
        </div>

        {settings.customCategories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {settings.customCategories.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-xs text-blue-200"
              >
                {c.label}
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(c.id)}
                  className="text-rose-300 hover:text-rose-200 cursor-pointer"
                  aria-label={`Delete group ${c.label}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
          {settings.pages.map((pg, idx) => {
            const route = SS_ROUTE_MAP.find((r) => r.id === pg.id)
            if (!route) return null
            const cannotHide = Boolean(route.lockedVisible) || pg.id === currentPageId
            return (
              <div
                key={pg.id}
                draggable
                onDragStart={() => setDragPageId(pg.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropPage(pg.id)}
                className={`p-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                  pg.hidden
                    ? "bg-slate-950/50 border-slate-800/70 opacity-65"
                    : "bg-slate-950/90 border-slate-800"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GripVertical className="h-4 w-4 text-slate-500 cursor-grab shrink-0" />
                  <span className="text-xs font-bold text-white truncate">{route.label}</span>
                  {pg.id === currentPageId && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 font-semibold">
                      Current
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={pg.categoryId}
                    onChange={(e) =>
                      apply(
                        (p) => ({
                          ...p,
                          pages: p.pages.map((x) => (x.id === pg.id ? { ...x, categoryId: e.target.value } : x)),
                        }),
                        `Moved ${route.label}`
                      )
                    }
                    className="h-9 px-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                    aria-label={`Group for ${route.label}`}
                  >
                    {allCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <HealthTooltip content="Move page up">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, -1)}
                      className="h-9 w-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                      aria-label={`Move ${route.label} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Move page down">
                    <button
                      type="button"
                      disabled={idx === settings.pages.length - 1}
                      onClick={() => movePage(idx, 1)}
                      className="h-9 w-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                      aria-label={`Move ${route.label} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </HealthTooltip>
                  <HealthTooltip
                    content={
                      cannotHide
                        ? "Dashboard, Settings, and the current page cannot be hidden"
                        : pg.hidden
                        ? "Show page in menu and tab bar"
                        : "Hide page (still reachable via Search & Hidden pages)"
                    }
                  >
                    <button
                      type="button"
                      disabled={cannotHide}
                      onClick={() =>
                        apply(
                          (p) => ({
                            ...p,
                            pages: p.pages.map((x) => (x.id === pg.id ? { ...x, hidden: !x.hidden } : x)),
                          }),
                          pg.hidden ? `Shown ${route.label}` : `Hidden ${route.label}`
                        )
                      }
                      className={`h-9 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 ${
                        pg.hidden
                          ? "bg-amber-500/20 text-amber-200 border border-amber-500/30"
                          : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                      }`}
                    >
                      {pg.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{pg.hidden ? "Hidden" : "Shown"}</span>
                    </button>
                  </HealthTooltip>
                </div>
              </div>
            )
          })}
        </div>

        {/* Live Menu Preview */}
        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Menu Preview</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {allCategories.map((cat) => {
              const items = settings.pages.filter((p) => !p.hidden && p.categoryId === cat.id)
              if (items.length === 0) return null
              return (
                <div key={cat.id} className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                  <div className="text-[11px] font-bold text-blue-300 mb-1">{cat.label}</div>
                  <div className="flex flex-wrap gap-1">
                    {items.map((p) => {
                      const r = SS_ROUTE_MAP.find((x) => x.id === p.id)
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onNavigatePage?.(p.id)}
                          className="text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        >
                          {r?.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </SectionCard>

      {/* 2. DISPLAY & NAVIGATION */}
      <SectionCard id="display" title="Display & Navigation" subtitle="Desktop tabs, phone menu, density, text size, and category taps">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-200">Desktop navigation</div>
            <div className="flex gap-2">
              {([
                ["tabs_and_menu", "Tab bar + menu (default)"],
                ["menu_only", "Menu only"],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => apply((p) => ({ ...p, appearance: { ...p.appearance, desktopNavMode: val } }), lbl)}
                  className={`flex-1 min-h-[40px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    settings.appearance.desktopNavMode === val
                      ? "bg-blue-600 text-white"
                      : "bg-slate-900 text-slate-300 border border-slate-700"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-200">Phone navigation</div>
            <div className="flex gap-2">
              {([
                ["slideout", "Slide-out menu (default)"],
                ["chip_bar", "Compact chip bar"],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => apply((p) => ({ ...p, appearance: { ...p.appearance, phoneNavMode: val } }), lbl)}
                  className={`flex-1 min-h-[40px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    settings.appearance.phoneNavMode === val
                      ? "bg-blue-600 text-white"
                      : "bg-slate-900 text-slate-300 border border-slate-700"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-200">When tapping a category</div>
            <div className="flex gap-2">
              {([
                ["last_used", "Last used page (default)"],
                ["first", "First visible page"],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    apply((p) => ({ ...p, appearance: { ...p.appearance, categoryTapBehavior: val } }), lbl)
                  }
                  className={`flex-1 min-h-[40px] px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    settings.appearance.categoryTapBehavior === val
                      ? "bg-blue-600 text-white"
                      : "bg-slate-900 text-slate-300 border border-slate-700"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-200">Density &amp; Text size</div>
            <div className="flex gap-2">
              {(["comfortable", "compact"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => apply((p) => ({ ...p, appearance: { ...p.appearance, density: d } }))}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    settings.appearance.density === d
                      ? "bg-blue-600 text-white"
                      : "bg-slate-900 text-slate-300 border border-slate-700"
                  }`}
                >
                  {d}
                </button>
              ))}
              {(["small", "default", "large"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => apply((p) => ({ ...p, appearance: { ...p.appearance, textSize: sz } }))}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    settings.appearance.textSize === sz
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-900 text-slate-300 border border-slate-700"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <div className="text-xs font-bold text-white">Remember collapsed/expanded state per device</div>
            <div className="text-[11px] text-slate-400">Stored locally in this browser (zero extra sync writes)</div>
          </div>
          <input
            type="checkbox"
            checked={settings.rememberCollapse}
            onChange={(e) => apply((p) => ({ ...p, rememberCollapse: e.target.checked }))}
            className="h-4 w-4 accent-blue-500"
          />
        </label>
      </SectionCard>

      {/* 3. STARTUP, EXIT & PIN LOCK */}
      <SectionCard id="startup" title="Startup, Exit & PIN Lock" subtitle="Where Social Security opens, where Exit returns, and app PIN lock">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <label className="text-xs font-bold text-slate-200 block">Startup page</label>
            <select
              value={settings.startup.landingPage}
              onChange={(e) =>
                apply((p) => ({ ...p, startup: { ...p.startup, landingPage: e.target.value } }), "Startup page saved")
              }
              className="w-full h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="dashboard">Dashboard (default)</option>
              <option value="last">Last page I used</option>
              {SS_ROUTE_MAP.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <label className="text-xs font-bold text-slate-200 block">When I exit, go to:</label>
            <select
              value={settings.startup.exitTarget}
              onChange={(e) =>
                apply(
                  (p) => ({
                    ...p,
                    startup: { ...p.startup, exitTarget: e.target.value as "previous" | "slh_dashboard" },
                  }),
                  "Exit destination saved"
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="previous">Page I came from (default)</option>
              <option value="slh_dashboard">SLH dashboard</option>
            </select>
          </div>
        </div>

        <label className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">PIN lock for Social Security</div>
              <div className="text-[11px] text-slate-400">
                Uses your Secure Life Hub PIN (re-locks automatically whenever you Exit)
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={pinEnabled}
            onChange={(e) => togglePinLock(e.target.checked)}
            className="h-4 w-4 accent-amber-500"
          />
        </label>
      </SectionCard>

      {/* 4. DASHBOARD SECTIONS */}
      <SectionCard id="dashboard" title="Dashboard Sections" subtitle="Show/hide, reorder, and choose default expand/collapse state">
        <div className="space-y-1.5">
          {settings.dashboard.sections.map((sec, idx) => {
            const meta = DEFAULT_SS_DASHBOARD_SECTIONS.find((d) => d.id === sec.id)
            return (
              <div
                key={sec.id}
                className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
              >
                <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sec.visible}
                    onChange={(e) =>
                      apply((p) => ({
                        ...p,
                        dashboard: {
                          sections: p.dashboard.sections.map((x) =>
                            x.id === sec.id ? { ...x, visible: e.target.checked } : x
                          ),
                        },
                      }))
                    }
                    className="h-4 w-4 accent-blue-500"
                  />
                  {meta?.label || sec.id}
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={sec.defaultState}
                    onChange={(e) =>
                      apply((p) => ({
                        ...p,
                        dashboard: {
                          sections: p.dashboard.sections.map((x) =>
                            x.id === sec.id ? { ...x, defaultState: e.target.value as any } : x
                          ),
                        },
                      }))
                    }
                    className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                  >
                    <option value="expanded">Expanded</option>
                    <option value="collapsed">Collapsed</option>
                    <option value="remember">Remember</option>
                  </select>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveDashSec(idx, -1)}
                    className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === settings.dashboard.sections.length - 1}
                    onClick={() => moveDashSec(idx, 1)}
                    className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </SectionCard>

      {/* 5. REMINDERS & OPTIONAL BLOCKS */}
      <SectionCard id="reminders" title="Reminders & Optional Features" subtitle="Lead times (in-app badges only) and optional panels">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
            <label className="text-xs font-bold text-slate-200 block">Reminder lead time</label>
            <select
              value={settings.reminders.leadDays}
              onChange={(e) =>
                apply((p) => ({
                  ...p,
                  reminders: { ...p.reminders, leadDays: Number(e.target.value) as 14 | 7 | 3 },
                }))
              }
              className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value={14}>14 days before</option>
              <option value={7}>7 days before (default)</option>
              <option value={3}>3 days before</option>
            </select>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
            <label className="text-xs font-bold text-slate-200 block">Awaiting reply after (days)</label>
            <input
              type="number"
              min={1}
              max={90}
              value={settings.reminders.awaitingReplyDays}
              onChange={(e) =>
                apply((p) => ({
                  ...p,
                  reminders: { ...p.reminders, awaitingReplyDays: Math.max(1, Number(e.target.value) || 7) },
                }))
              }
              className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
            <label className="text-xs font-bold text-slate-200 block">Appeal-reminder lead (days)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={settings.reminders.appealLeadDays}
              onChange={(e) =>
                apply((p) => ({
                  ...p,
                  reminders: { ...p.reminders, appealLeadDays: Math.max(1, Number(e.target.value) || 14) },
                }))
              }
              className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              ["showDepositLog", "Show Deposit Log"],
              ["showColaTracker", "Show COLA Tracker"],
              ["showWifeCoverage", "Show wife's employer coverage block"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="text-xs font-semibold text-slate-200">{label}</span>
              <input
                type="checkbox"
                checked={settings.features[key]}
                onChange={(e) =>
                  apply((p) => ({
                    ...p,
                    features: { ...p.features, [key]: e.target.checked },
                  }))
                }
                className="h-4 w-4 accent-blue-500"
              />
            </label>
          ))}
        </div>
      </SectionCard>

      {/* 6. EXPORT / IMPORT / RESET */}
      <SectionCard id="backup" title="Export, Import & Reset Settings" subtitle="Your saved Social Security records are never touched">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportSettings}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="h-4 w-4" /> Export Settings JSON
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <Upload className="h-4 w-4" /> Import Settings JSON
          </button>
          <input ref={importInputRef} type="file" accept="application/json" onChange={handleImportSettings} className="hidden" />
          <button
            type="button"
            onClick={() => {
              if (!window.confirm("Reset Social Security layout & display settings to defaults? Your data will NOT be touched.")) return
              apply(() => getDefaultSocialSecuritySettings(), "Layout reset to defaults")
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-bold text-rose-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" /> Reset Layout
          </button>
        </div>
      </SectionCard>
    </div>
  )
}
