"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  ExternalLink,
  Fan,
  HelpCircle,
  Home,
  Lightbulb,
  Lock,
  Moon,
  Pencil,
  Play,
  Plug,
  Plus,
  Smartphone,
  Speaker,
  Thermometer,
  Trash2,
  Tv,
  Wrench,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "./auth-provider"
import { HomeInfoTab } from "./home-info-tab"
import { HomeAssistantTab } from "./home-assistant-tab"
import { HealthTooltip } from "./health-ui/health-tooltip"
import {
  COMMON_MAINTENANCE_PRESETS,
  buildDeviceLaunchTarget,
  calculateNextDueDate,
  deleteHomeAutomationItem,
  diffDaysFromToday,
  getTodayLocalISO,
  isAndroidUserAgent,
  loadHomeAutomationItems,
  markReminderDone,
  readCachedHomeAutomationItems,
  saveHomeAutomationItem,
  type HomeAutomationItem,
  type HomeDeviceData,
  type HomeMaintenanceData,
  type HomeSceneData,
  type HomeSceneStep,
  type MaintenanceIntervalType,
} from "@/lib/home-automation"

const DEVICE_ICON_OPTIONS = [
  { key: "fan", label: "Fan / Lamp", Icon: Fan },
  { key: "lightbulb", label: "Light", Icon: Lightbulb },
  { key: "plug", label: "Smart Plug", Icon: Plug },
  { key: "thermometer", label: "Thermostat", Icon: Thermometer },
  { key: "lock", label: "Lock", Icon: Lock },
  { key: "camera", label: "Camera", Icon: Camera },
  { key: "speaker", label: "Speaker", Icon: Speaker },
  { key: "tv", label: "TV", Icon: Tv },
  { key: "home", label: "Home", Icon: Home },
] as const

const ROOM_OPTIONS = ["Kitchen", "Bedroom", "Living Room", "Bathroom", "Garage", "Basement", "Office", "Outdoor", "Other"]

function DeviceIcon({ name, className = "h-5 w-5" }: { name?: string; className?: string }) {
  const found = DEVICE_ICON_OPTIONS.find((o) => o.key === name)
  const Icon = found ? found.Icon : Home
  return <Icon className={className} />
}

export interface HomeAutomationProps {
  onOpenHelp?: (topic?: string) => void
  onNavigate?: (href: string) => void
}

export default function HomeAutomationPage({ onOpenHelp, onNavigate }: HomeAutomationProps) {
  const { user } = useAuth()
  const userId = user?.id

  const [tab, setTab] = useState<"devices" | "scenes" | "maintenance" | "info" | "ha">("devices")
  const [items, setItems] = useState<HomeAutomationItem[]>(() => readCachedHomeAutomationItems())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isAndroid, setIsAndroid] = useState(false)

  // Device modal
  const [deviceModal, setDeviceModal] = useState(false)
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null)
  const [devForm, setDevForm] = useState<HomeDeviceData>({
    name: "",
    room: "Kitchen",
    icon: "fan",
    appName: "",
    androidPackage: "",
    webUrl: "",
    warrantyEndDate: "",
    notes: "",
  })

  // Scene modal & Run checklist
  const [sceneModal, setSceneModal] = useState(false)
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null)
  const [sceneName, setSceneName] = useState("")
  const [sceneSteps, setSceneSteps] = useState<HomeSceneStep[]>([])
  const [runningScene, setRunningScene] = useState<HomeAutomationItem<HomeSceneData> | null>(null)
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({})

  // Maintenance modal
  const [maintModal, setMaintModal] = useState(false)
  const [editingMaintId, setEditingMaintId] = useState<string | null>(null)
  const [maintForm, setMaintForm] = useState<HomeMaintenanceData>({
    name: "",
    intervalType: "quarterly",
    customDays: 90,
    lastDoneDate: getTodayLocalISO(),
    nextDueDate: calculateNextDueDate(getTodayLocalISO(), "quarterly"),
    notes: "",
  })

  useEffect(() => {
    setIsAndroid(isAndroidUserAgent())
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    loadHomeAutomationItems(userId)
      .then((list) => {
        if (active) setItems(list)
      })
      .catch((err) => {
        if (active) setError(err?.message || "Could not load Home Automation data.")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  const devices = useMemo(
    () =>
      (items.filter((i) => i.kind === "device") as HomeAutomationItem<HomeDeviceData>[]).sort(
        (a, b) => (a.data.sortOrder ?? 999) - (b.data.sortOrder ?? 999)
      ),
    [items]
  )
  const scenes = useMemo(
    () =>
      (items.filter((i) => i.kind === "scene") as HomeAutomationItem<HomeSceneData>[]).sort(
        (a, b) => (a.data.sortOrder ?? 999) - (b.data.sortOrder ?? 999)
      ),
    [items]
  )
  const reminders = useMemo(
    () =>
      (items.filter((i) => i.kind === "maintenance") as HomeAutomationItem<HomeMaintenanceData>[]).sort((a, b) => {
        const da = diffDaysFromToday(a.data.nextDueDate) ?? 99999
        const db = diffDaysFromToday(b.data.nextDueDate) ?? 99999
        return da - db
      }),
    [items]
  )

  const upsertLocal = (saved: HomeAutomationItem) => {
    setItems((prev) => {
      const exists = prev.some((x) => x.id === saved.id)
      return exists ? prev.map((x) => (x.id === saved.id ? saved : x)) : [...prev, saved]
    })
  }

  const handleOpenDevice = (dev: HomeDeviceData) => {
    const launch = buildDeviceLaunchTarget(dev, isAndroid)
    if (launch.mode === "non_android") {
      toast.info(launch.message || "Use your Android phone to open this Bluetooth app.")
      if (launch.webUrl) {
        window.open(launch.webUrl, "_blank", "noopener,noreferrer")
      }
      return
    }
    if (launch.url) {
      window.location.href = launch.url
    }
  }

  const handleReorder = async <T extends { sortOrder?: number }>(
    list: HomeAutomationItem<T>[],
    idx: number,
    dir: -1 | 1
  ) => {
    const target = idx + dir
    if (target < 0 || target >= list.length) return
    const nextList = [...list]
    ;[nextList[idx], nextList[target]] = [nextList[target], nextList[idx]]
    for (let i = 0; i < nextList.length; i++) {
      const updated = { ...nextList[i], data: { ...nextList[i].data, sortOrder: i } } as unknown as HomeAutomationItem
      upsertLocal(updated)
      await saveHomeAutomationItem(updated, userId)
    }
  }

  const openNewDevice = () => {
    setEditingDeviceId(null)
    setDevForm({
      name: "",
      room: "Kitchen",
      icon: "lightbulb",
      appName: "",
      androidPackage: "",
      webUrl: "",
      warrantyEndDate: "",
      notes: "",
    })
    setDeviceModal(true)
  }

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!devForm.name.trim()) {
      toast.error("Enter a device name")
      return
    }
    const id = editingDeviceId || crypto.randomUUID()
    const saved = await saveHomeAutomationItem(
      {
        id,
        kind: "device",
        data: {
          ...devForm,
          name: devForm.name.trim(),
          sortOrder: editingDeviceId ? devForm.sortOrder : devices.length,
        },
      },
      userId
    )
    upsertLocal(saved)
    setDeviceModal(false)
    toast.success(editingDeviceId ? "Device updated" : "Device added")
  }

  const handleDeleteItem = async (id: string, label: string) => {
    if (!window.confirm(`Delete "${label}"?`)) return
    await deleteHomeAutomationItem(id, userId)
    setItems((prev) => prev.filter((x) => x.id !== id))
    toast.success("Deleted")
  }

  const openNewScene = () => {
    setEditingSceneId(null)
    setSceneName("")
    setSceneSteps([{ id: `st-${Date.now()}`, text: "", kind: "check" }])
    setSceneModal(true)
  }

  const openEditScene = (scene: HomeAutomationItem<HomeSceneData>) => {
    setEditingSceneId(scene.id)
    setSceneName(scene.data.name)
    setSceneSteps(scene.data.steps.length ? [...scene.data.steps] : [{ id: `st-${Date.now()}`, text: "", kind: "check" }])
    setSceneModal(true)
  }

  const handleSaveScene = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!sceneName.trim()) {
      toast.error("Enter a scene name")
      return
    }
    const cleanSteps = sceneSteps.filter((s) => s.text.trim())
    const id = editingSceneId || crypto.randomUUID()
    const saved = await saveHomeAutomationItem(
      {
        id,
        kind: "scene",
        data: { name: sceneName.trim(), steps: cleanSteps, sortOrder: editingSceneId ? undefined : scenes.length },
      },
      userId
    )
    upsertLocal(saved)
    setSceneModal(false)
    toast.success(editingSceneId ? "Scene updated" : "Scene created")
  }

  const startRunScene = (scene: HomeAutomationItem<HomeSceneData>) => {
    // Checkmarks always reset when reopening a scene (pure checklist, never stores med data)
    setCheckedSteps({})
    setRunningScene(scene)
  }

  const openNewMaint = (preset?: { name: string; intervalType: MaintenanceIntervalType; customDays?: number; notes?: string }) => {
    const today = getTodayLocalISO()
    const intervalType = preset?.intervalType || "quarterly"
    setEditingMaintId(null)
    setMaintForm({
      name: preset?.name || "",
      intervalType,
      customDays: preset?.customDays || 90,
      lastDoneDate: today,
      nextDueDate: calculateNextDueDate(today, intervalType, preset?.customDays || 90),
      notes: preset?.notes || "",
    })
    setMaintModal(true)
  }

  const handleSaveMaint = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!maintForm.name.trim()) {
      toast.error("Enter a reminder name")
      return
    }
    const baseDone = maintForm.lastDoneDate || getTodayLocalISO()
    const nextDue =
      maintForm.nextDueDate || calculateNextDueDate(baseDone, maintForm.intervalType, maintForm.customDays)
    const id = editingMaintId || crypto.randomUUID()
    const saved = await saveHomeAutomationItem(
      {
        id,
        kind: "maintenance",
        data: { ...maintForm, name: maintForm.name.trim(), lastDoneDate: baseDone, nextDueDate: nextDue },
      },
      userId
    )
    upsertLocal(saved)
    setMaintModal(false)
    toast.success(editingMaintId ? "Reminder updated" : "Reminder added")
  }

  const handleMarkDone = async (rem: HomeAutomationItem<HomeMaintenanceData>) => {
    const nextData = markReminderDone(rem.data)
    const saved = await saveHomeAutomationItem({ ...rem, data: nextData }, userId)
    upsertLocal(saved)
    toast.success(`Marked done. Next due: ${nextData.nextDueDate}`)
  }

  return (
    <div className="max-w-5xl mx-auto p-3 sm:p-6 pb-20 space-y-4 text-white">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
            <Home className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">Home Automation</h1>
              {onOpenHelp && (
                <HealthTooltip content="Open help guide for the active Home Automation tab.">
                  <button
                    type="button"
                    onClick={() => onOpenHelp(`home-automation:home-${tab}`)}
                    aria-label="Help for current Home Automation tab"
                    className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <HelpCircle className="h-4 w-4" />
                  </button>
                </HealthTooltip>
              )}
            </div>
            <p className="text-xs text-slate-400">
              SLH opens the device&apos;s own app. It can&apos;t control devices directly.
            </p>
          </div>
        </div>
        {tab !== "info" && tab !== "ha" && (
        <HealthTooltip content={tab === "devices" ? "Add a new smart device tile." : tab === "scenes" ? "Create a new tap-through checklist scene." : "Add a new repeating home maintenance reminder."}>
          <button
            type="button"
            onClick={() => (tab === "devices" ? openNewDevice() : tab === "scenes" ? openNewScene() : openNewMaint())}
            aria-label={tab === "devices" ? "Add device" : tab === "scenes" ? "Add scene" : "Add reminder"}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Add {tab === "devices" ? "device" : tab === "scenes" ? "scene" : "reminder"}</span>
          </button>
        </HealthTooltip>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-900 border border-white/10 overflow-x-auto">
        {(
          [
            { id: "devices", label: `Devices`, tip: "Launch your smart device apps and keep notes on each device." },
            { id: "scenes", label: `Scenes`, tip: "Tap-through checklists such as Bedtime or Leaving home." },
            { id: "maintenance", label: `Care`, tip: "Home maintenance reminders and warranty dates." },
            { id: "info", label: "Info", tip: "Appliances, Wi-Fi, breaker panel, paint, contacts and manuals." },
            { id: "ha", label: "HA", tip: "Direct Home Assistant WebSocket dashboard & Tablet mode (zero Supabase egress)." },
          ] as const
        ).map((t) => (
          <HealthTooltip key={t.id} content={t.tip}>
            <button
              type="button"
              onClick={() => setTab(t.id)}
              aria-label={t.label}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-black transition-colors cursor-pointer w-full ${
                tab === t.id ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          </HealthTooltip>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>
      )}

      {loading && items.length === 0 && tab !== "ha" ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading Home Automation...</div>
      ) : tab === "ha" ? (
        <HomeAssistantTab />
      ) : tab === "info" ? (
        <HomeInfoTab userId={userId} items={items} onItemsChange={setItems} />
      ) : tab === "devices" ? (
        devices.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-2">
            <Home className="h-8 w-8 text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-slate-300">No devices yet. Tap + to add one.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {devices.map((dev, idx) => {
              const launch = buildDeviceLaunchTarget(dev.data, isAndroid)
              const warrantyDays = dev.data.warrantyEndDate ? diffDaysFromToday(dev.data.warrantyEndDate) : null
              return (
                <div key={dev.id} className="p-4 rounded-2xl bg-slate-900 border border-white/10 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                          <DeviceIcon name={dev.data.icon} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-white truncate">{dev.data.name}</h3>
                          <div className="text-[11px] text-slate-400 truncate">
                            {dev.data.room || "Home"}
                            {dev.data.appName ? ` · ${dev.data.appName}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <HealthTooltip content="Move this device earlier in the list.">
                          <button type="button" onClick={() => handleReorder(devices, idx, -1)} disabled={idx === 0} aria-label="Move device up" className="h-7 w-7 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Move this device later in the list.">
                          <button type="button" onClick={() => handleReorder(devices, idx, 1)} disabled={idx === devices.length - 1} aria-label="Move device down" className="h-7 w-7 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>

                    {dev.data.notes && (
                      <p className="text-[11px] text-slate-400 whitespace-pre-wrap break-words">{dev.data.notes}</p>
                    )}

                    {warrantyDays !== null && warrantyDays <= 30 && (
                      <HealthTooltip content="Warranty expires within 30 days or has already ended.">
                        <div
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                            warrantyDays < 0
                              ? "bg-rose-500/15 border-rose-500/35 text-rose-200"
                              : "bg-amber-500/15 border-amber-400/35 text-amber-200"
                          }`}
                        >
                          Warranty {warrantyDays < 0 ? `ended ${Math.abs(warrantyDays)}d ago` : `ends in ${warrantyDays}d`} ({dev.data.warrantyEndDate})
                        </div>
                      </HealthTooltip>
                    )}

                    {launch.mode === "non_android" && (
                      <HealthTooltip content="Bluetooth device apps launch on Android phones; use your phone or the optional web link.">
                        <div className="flex items-start gap-1.5 p-2 rounded-lg bg-slate-950/70 border border-slate-800 text-[10px] text-slate-400">
                          <Smartphone className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-500" />
                          <span>{launch.message}</span>
                        </div>
                      </HealthTooltip>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pt-2 border-t border-white/5">
                    <HealthTooltip content={launch.mode === "play_search" ? "Opens Play Store search for this app on Android." : "Opens this device's companion app on Android."}>
                      <button
                        type="button"
                        onClick={() => handleOpenDevice(dev.data)}
                        aria-label={`Open app for ${dev.data.name}`}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open app</span>
                      </button>
                    </HealthTooltip>
                    {dev.data.webUrl && (
                      <HealthTooltip content="Opens this device's optional web link in a new tab.">
                        <a
                          href={dev.data.webUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open web link for ${dev.data.name}`}
                          className="h-10 w-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 inline-flex items-center justify-center shrink-0"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </HealthTooltip>
                    )}
                    <HealthTooltip content="Edit this device's name, room, app package, web link, warranty, or notes.">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDeviceId(dev.id)
                          setDevForm({ ...dev.data })
                          setDeviceModal(true)
                        }}
                        aria-label={`Edit ${dev.data.name}`}
                        className="h-10 w-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-300 inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Delete this device tile.">
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(dev.id, dev.data.name)}
                        aria-label={`Delete ${dev.data.name}`}
                        className="h-10 w-10 rounded-xl bg-rose-950/50 hover:bg-rose-500/25 text-rose-300 inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </HealthTooltip>
                  </div>
                </div>
              )
            })}
          </div>
        )
      ) : tab === "scenes" ? (
        scenes.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-2">
            <Moon className="h-8 w-8 text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-slate-300">No scenes yet. Tap + Add scene to create a checklist.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {scenes.map((scene, idx) => (
              <div key={scene.id} className="p-4 rounded-2xl bg-slate-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-white">{scene.data.name}</h3>
                  <p className="text-[11px] text-slate-400">
                    {scene.data.steps.length} step{scene.data.steps.length === 1 ? "" : "s"} · Checklist resets each run
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <HealthTooltip content="Opens this scene as a full-screen tap-through checklist (checkmarks reset every run).">
                    <button
                      type="button"
                      onClick={() => startRunScene(scene)}
                      aria-label={`Run scene ${scene.data.name}`}
                      className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" /> Run scene
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Move this scene earlier in the list.">
                    <button type="button" onClick={() => handleReorder(scenes, idx, -1)} disabled={idx === 0} aria-label="Move scene up" className="h-10 w-9 rounded-xl bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Move this scene later in the list.">
                    <button type="button" onClick={() => handleReorder(scenes, idx, 1)} disabled={idx === scenes.length - 1} aria-label="Move scene down" className="h-10 w-9 rounded-xl bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Edit this scene's name or steps.">
                    <button type="button" onClick={() => openEditScene(scene)} aria-label={`Edit ${scene.data.name}`} className="h-10 w-10 rounded-xl bg-slate-800 text-blue-300 inline-flex items-center justify-center cursor-pointer">
                      <Pencil className="h-4 w-4" />
                    </button>
                  </HealthTooltip>
                  <HealthTooltip content="Delete this scene.">
                    <button type="button" onClick={() => handleDeleteItem(scene.id, scene.data.name)} aria-label={`Delete ${scene.data.name}`} className="h-10 w-10 rounded-xl bg-rose-950/50 text-rose-300 inline-flex items-center justify-center cursor-pointer">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </HealthTooltip>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {/* Quick-add common maintenance presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="text-[10px] font-black uppercase text-slate-400 shrink-0 mr-1">Quick add:</span>
            {COMMON_MAINTENANCE_PRESETS.map((p) => (
              <HealthTooltip key={p.name} content={`Prefills a new ${p.name} reminder with its suggested repeat schedule.`}>
                <button
                  type="button"
                  onClick={() => openNewMaint(p)}
                  aria-label={`Quick add ${p.name}`}
                  className="px-2.5 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 shrink-0 cursor-pointer"
                >
                  + {p.name}
                </button>
              </HealthTooltip>
            ))}
          </div>

          {reminders.length === 0 ? (
            <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-2">
              <Wrench className="h-8 w-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-300">No maintenance reminders yet. Tap a preset or + Add reminder.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {reminders.map((rem) => {
                const days = diffDaysFromToday(rem.data.nextDueDate)
                const isOverdue = days !== null && days < 0
                const isSoon = days !== null && days >= 0 && days <= 14
                return (
                  <div
                    key={rem.id}
                    className={`p-4 rounded-2xl bg-slate-900 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isOverdue ? "border-rose-500/60" : isSoon ? "border-amber-400/50" : "border-white/10"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-black text-white">{rem.data.name}</h3>
                        <HealthTooltip content={isOverdue ? "Past its due date — tap Mark done once completed." : isSoon ? "Due within 14 days." : "Upcoming maintenance reminder."}>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isOverdue
                                ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                                : isSoon
                                  ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                                  : "bg-slate-800 border-slate-700 text-slate-300"
                            }`}
                          >
                            {days === null
                              ? "No date"
                              : isOverdue
                                ? `Overdue ${Math.abs(days)}d`
                                : days === 0
                                  ? "Due today"
                                  : `Due in ${days}d`}
                          </span>
                        </HealthTooltip>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Next due: <strong className="text-slate-200">{rem.data.nextDueDate || "—"}</strong> · Last done: {rem.data.lastDoneDate || "—"} · Repeats: {rem.data.intervalType === "custom_days" ? `Every ${rem.data.customDays || 30}d` : rem.data.intervalType}
                      </div>
                      {rem.data.notes && <p className="text-[11px] text-slate-400">{rem.data.notes}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <HealthTooltip content="Sets last done to today and moves the next due date forward.">
                        <button
                          type="button"
                          onClick={() => handleMarkDone(rem)}
                          aria-label={`Mark ${rem.data.name} done`}
                          className="h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Mark done
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content="Edit this reminder's name, repeat interval, or due dates.">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMaintId(rem.id)
                            setMaintForm({ ...rem.data })
                            setMaintModal(true)
                          }}
                          aria-label={`Edit ${rem.data.name}`}
                          className="h-10 w-10 rounded-xl bg-slate-800 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content="Delete this maintenance reminder.">
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(rem.id, rem.data.name)}
                          aria-label={`Delete ${rem.data.name}`}
                          className="h-10 w-10 rounded-xl bg-rose-950/50 text-rose-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </HealthTooltip>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* RUN SCENE FULL-WIDTH CHECKLIST */}
      {runningScene && (
        <div className="fixed inset-0 z-[130] bg-slate-950/95 backdrop-blur-sm flex flex-col p-4 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
            <h2 className="text-lg font-black text-white">{runningScene.data.name}</h2>
            <button type="button" onClick={() => setRunningScene(null)} aria-label="Close scene checklist" className="h-10 w-10 rounded-xl bg-slate-800 text-slate-200 inline-flex items-center justify-center cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2.5 max-w-xl w-full mx-auto">
            {runningScene.data.steps.map((step) => {
              const checked = Boolean(checkedSteps[step.id])
              return (
                <div key={step.id} className="p-3.5 rounded-2xl bg-slate-900 border border-white/10 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setCheckedSteps((prev) => ({ ...prev, [step.id]: !checked }))}
                    aria-label={checked ? `Uncheck ${step.text}` : `Check ${step.text}`}
                    className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                      checked ? "bg-emerald-500 border-emerald-400 text-slate-950" : "bg-slate-950 border-slate-600"
                    }`}
                  >
                    {checked && <Check className="h-5 w-5 stroke-[3]" />}
                  </button>
                  <span className={`flex-1 text-sm font-bold ${checked ? "line-through text-slate-500" : "text-white"}`}>
                    {step.text}
                  </span>
                  {step.kind === "slh_page" && step.slhHref && (
                    <button
                      type="button"
                      onClick={() => {
                        setRunningScene(null)
                        onNavigate?.(step.slhHref!)
                      }}
                      className="h-9 px-3 rounded-xl bg-blue-600 text-xs font-black text-white cursor-pointer shrink-0"
                    >
                      Open
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <div className="pt-4 max-w-xl w-full mx-auto">
            <button
              type="button"
              onClick={() => {
                setCheckedSteps({})
                setRunningScene(null)
              }}
              className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-sm font-black text-white cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* DEVICE MODAL */}
      {deviceModal && (
        <div className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSaveDevice} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">{editingDeviceId ? "Edit Device" : "Add Device"}</h3>
              <button type="button" onClick={() => setDeviceModal(false)} className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-400 mb-1">Device Name *</label>
                <input required value={devForm.name} onChange={(e) => setDevForm({ ...devForm, name: e.target.value })} placeholder="e.g. Kitchen Fan Lamp" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">Room</label>
                <select value={devForm.room} onChange={(e) => setDevForm({ ...devForm, room: e.target.value })} className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white">
                  {ROOM_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">Icon</label>
                <select value={devForm.icon} onChange={(e) => setDevForm({ ...devForm, icon: e.target.value })} className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white">
                  {DEVICE_ICON_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">App Name (for Play search)</label>
                <input value={devForm.appName || ""} onChange={(e) => setDevForm({ ...devForm, appName: e.target.value })} placeholder="e.g. FanLampPro" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-400 mb-1">Android Package Name (optional)</label>
              <input value={devForm.androidPackage || ""} onChange={(e) => setDevForm({ ...devForm, androidPackage: e.target.value })} placeholder="Find it in the Play Store address after id=" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-400 mb-1">Web Link (optional)</label>
                <input value={devForm.webUrl || ""} onChange={(e) => setDevForm({ ...devForm, webUrl: e.target.value })} placeholder="https://..." className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">Warranty End Date</label>
                <input type="date" value={devForm.warrantyEndDate || ""} onChange={(e) => setDevForm({ ...devForm, warrantyEndDate: e.target.value })} className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-400 mb-1">Notes (model, purchase date, Amazon link)</label>
              <textarea rows={3} value={devForm.notes || ""} onChange={(e) => setDevForm({ ...devForm, notes: e.target.value })} className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setDeviceModal(false)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="h-9 px-5 rounded-xl bg-blue-600 font-black cursor-pointer">Save Device</button>
            </div>
          </form>
        </div>
      )}

      {/* SCENE MODAL */}
      {sceneModal && (
        <div className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSaveScene} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">{editingSceneId ? "Edit Scene" : "Add Scene"}</h3>
              <button type="button" onClick={() => setSceneModal(false)} className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div>
              <label className="block font-bold text-slate-400 mb-1">Scene Name *</label>
              <input required value={sceneName} onChange={(e) => setSceneName(e.target.value)} placeholder="e.g. Bedtime, Leaving home" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            </div>
            <div className="space-y-2">
              <label className="block font-bold text-slate-400">Steps</label>
              {sceneSteps.map((st, idx) => (
                <div key={st.id} className="flex items-center gap-2">
                  <input
                    value={st.text}
                    onChange={(e) => setSceneSteps((prev) => prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)))}
                    placeholder={`Step ${idx + 1}...`}
                    className="flex-1 h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                  <button type="button" onClick={() => setSceneSteps((prev) => prev.filter((_, i) => i !== idx))} aria-label="Remove step" className="h-9 w-9 rounded-xl bg-rose-950/50 text-rose-300 inline-flex items-center justify-center cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => setSceneSteps((prev) => [...prev, { id: `st-${Date.now()}`, text: "", kind: "check" }])} className="h-8 px-3 rounded-lg bg-slate-800 text-slate-200 font-bold cursor-pointer">
                + Add step
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setSceneModal(false)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="h-9 px-5 rounded-xl bg-blue-600 font-black cursor-pointer">Save Scene</button>
            </div>
          </form>
        </div>
      )}

      {/* MAINTENANCE MODAL */}
      {maintModal && (
        <div className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSaveMaint} className="w-full max-w-md rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-xs text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">{editingMaintId ? "Edit Reminder" : "Add Maintenance Reminder"}</h3>
              <button type="button" onClick={() => setMaintModal(false)} className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div>
              <label className="block font-bold text-slate-400 mb-1">Reminder Name *</label>
              <input required value={maintForm.name} onChange={(e) => setMaintForm({ ...maintForm, name: e.target.value })} placeholder="e.g. Furnace filter" className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-400 mb-1">Repeat Interval</label>
                <select
                  value={maintForm.intervalType}
                  onChange={(e) => {
                    const intervalType = e.target.value as MaintenanceIntervalType
                    setMaintForm((prev) => ({
                      ...prev,
                      intervalType,
                      nextDueDate: calculateNextDueDate(prev.lastDoneDate || getTodayLocalISO(), intervalType, prev.customDays),
                    }))
                  }}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Every 3 months</option>
                  <option value="semiannual">Every 6 months</option>
                  <option value="yearly">Yearly</option>
                  <option value="custom_days">Custom days</option>
                </select>
              </div>
              {maintForm.intervalType === "custom_days" && (
                <div>
                  <label className="block font-bold text-slate-400 mb-1">Days</label>
                  <input
                    type="number"
                    min={1}
                    value={maintForm.customDays || 30}
                    onChange={(e) => {
                      const d = Math.max(1, Number(e.target.value || 30))
                      setMaintForm((prev) => ({
                        ...prev,
                        customDays: d,
                        nextDueDate: calculateNextDueDate(prev.lastDoneDate || getTodayLocalISO(), "custom_days", d),
                      }))
                    }}
                    className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-400 mb-1">Last Done Date</label>
                <input
                  type="date"
                  value={maintForm.lastDoneDate || ""}
                  onChange={(e) => {
                    const ld = e.target.value
                    setMaintForm((prev) => ({
                      ...prev,
                      lastDoneDate: ld,
                      nextDueDate: ld ? calculateNextDueDate(ld, prev.intervalType, prev.customDays) : prev.nextDueDate,
                    }))
                  }}
                  className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">Next Due Date</label>
                <input type="date" value={maintForm.nextDueDate || ""} onChange={(e) => setMaintForm({ ...maintForm, nextDueDate: e.target.value })} className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-400 mb-1">Notes</label>
              <textarea rows={2} value={maintForm.notes || ""} onChange={(e) => setMaintForm({ ...maintForm, notes: e.target.value })} className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setMaintModal(false)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="h-9 px-5 rounded-xl bg-blue-600 font-black cursor-pointer">Save Reminder</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
