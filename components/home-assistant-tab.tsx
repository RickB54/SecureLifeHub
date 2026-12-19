"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Battery,
  Blinds,
  Camera,
  CloudSun,
  DoorOpen,
  Eye,
  EyeOff,
  Fan,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  Music,
  Pause,
  Play,
  Power,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Star,
  Thermometer,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "./health-ui/health-tooltip"
import {
  buildCorsSnippet,
  buildHaWsUrl,
  buildServiceCallMessage,
  clearHaConfig,
  computeHaSummary,
  getEntityDomain,
  isConfirmationRequiredDomain,
  isHttpBlockedFromHttps,
  loadHaConfig,
  loadHaPrefs,
  normalizeHaUrl,
  saveHaConfig,
  saveHaPrefs,
  testHaConnection,
  type HaArea,
  type HaConfig,
  type HaConnectionState,
  type HaDiagnostic,
  type HaEntity,
  type HaPrefs,
} from "@/lib/home-assistant"

function friendlyName(e: HaEntity): string {
  return String(e.attributes?.friendly_name || e.entity_id)
}

function formatLastChanged(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return `Updated ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
}

export function HomeAssistantTab() {
  const [config, setConfig] = useState<HaConfig | null>(null)
  const [prefs, setPrefs] = useState<HaPrefs>({ favorites: [], order: [], showTodayChips: false })
  const [showConnect, setShowConnect] = useState(false)
  const [showSetupGuide, setShowSetupGuide] = useState(false)

  // Connect form
  const [urlInput, setUrlInput] = useState("")
  const [tokenInput, setTokenInput] = useState("")
  const [showToken, setShowToken] = useState(false)
  const [testing, setTesting] = useState(false)
  const [diagnostic, setDiagnostic] = useState<HaDiagnostic | null>(null)

  // Live WS state
  const [connState, setConnState] = useState<HaConnectionState>("disconnected")
  const [areas, setAreas] = useState<HaArea[]>([])
  const [entities, setEntities] = useState<Record<string, HaEntity>>({})
  const [selectedRoom, setSelectedRoom] = useState<string>("all")
  const [confirmEntity, setConfirmEntity] = useState<{ entity: HaEntity; actionLabel: string; service: string; domain: string } | null>(null)

  // Camera snapshot timestamp (refresh only on tap!)
  const [cameraRefreshMap, setCameraRefreshMap] = useState<Record<string, number>>({})

  // Tablet / Wall mode
  const [tabletMode, setTabletMode] = useState(false)
  const [dimmed, setDimmed] = useState(false)
  const [clockText, setClockText] = useState("")
  const wakeLockRef = useRef<any>(null)
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // WebSocket refs
  const wsRef = useRef<WebSocket | null>(null)
  const msgIdRef = useRef(1)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const backoffRef = useRef(1500)
  const entityAreaMapRef = useRef<Record<string, string>>({})
  const deviceAreaMapRef = useRef<Record<string, string>>({})

  // Hydrate saved config/prefs from localStorage only
  useEffect(() => {
    const savedCfg = loadHaConfig()
    const savedPrefs = loadHaPrefs()
    setPrefs(savedPrefs)
    if (savedCfg) {
      setConfig(savedCfg)
      setUrlInput(savedCfg.url)
      setTokenInput(savedCfg.token)
      setShowConnect(false)
    } else {
      setShowConnect(true)
    }
  }, [])

  const closeSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null
        wsRef.current.close()
      } catch {}
      wsRef.current = null
    }
  }, [])

  const sendService = useCallback((domain: string, service: string, entityId: string, serviceData?: Record<string, any>) => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      toast.error("Home Assistant is not connected.")
      return
    }
    const id = msgIdRef.current++
    ws.send(JSON.stringify(buildServiceCallMessage(id, domain, service, entityId, serviceData)))
  }, [])

  const connectLive = useCallback(
    (cfg: HaConfig) => {
      closeSocket()
      if (typeof document !== "undefined" && document.hidden) return
      const pageProto = typeof window !== "undefined" ? window.location.protocol : "https:"
      if (isHttpBlockedFromHttps(cfg.url, pageProto)) {
        setConnState("error")
        return
      }
      setConnState("connecting")
      let ws: WebSocket
      try {
        ws = new WebSocket(buildHaWsUrl(cfg.url))
      } catch {
        setConnState("offline")
        return
      }
      wsRef.current = ws

      const reqIds: Record<string, number> = {}

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || "{}"))
          if (msg.type === "auth_required") {
            ws.send(JSON.stringify({ type: "auth", access_token: cfg.token }))
          } else if (msg.type === "auth_ok") {
            backoffRef.current = 1500
            setConnState("connected")
            reqIds.areas = msgIdRef.current++
            ws.send(JSON.stringify({ id: reqIds.areas, type: "config/area_registry/list" }))
            reqIds.devices = msgIdRef.current++
            ws.send(JSON.stringify({ id: reqIds.devices, type: "config/device_registry/list" }))
            reqIds.entReg = msgIdRef.current++
            ws.send(JSON.stringify({ id: reqIds.entReg, type: "config/entity_registry/list" }))
            reqIds.states = msgIdRef.current++
            ws.send(JSON.stringify({ id: reqIds.states, type: "get_states" }))
            reqIds.sub = msgIdRef.current++
            ws.send(JSON.stringify({ id: reqIds.sub, type: "subscribe_events", event_type: "state_changed" }))
          } else if (msg.type === "auth_invalid") {
            setConnState("error")
            setShowConnect(true)
            setDiagnostic({
              kind: "bad_token",
              message: "Home Assistant rejected the saved token.",
              fix: "Create a new Long-Lived Access Token in HA Profile > Security.",
            })
            closeSocket()
          } else if (msg.type === "result" && msg.success && Array.isArray(msg.result)) {
            if (msg.id === reqIds.areas) {
              setAreas(msg.result.map((a: any) => ({ area_id: a.area_id, name: a.name })))
            } else if (msg.id === reqIds.devices) {
              const map: Record<string, string> = {}
              for (const d of msg.result) {
                if (d.id && d.area_id) map[d.id] = d.area_id
              }
              deviceAreaMapRef.current = map
            } else if (msg.id === reqIds.entReg) {
              const map: Record<string, string> = {}
              for (const er of msg.result) {
                if (er.entity_id) {
                  map[er.entity_id] = er.area_id || deviceAreaMapRef.current[er.device_id] || ""
                }
              }
              entityAreaMapRef.current = map
            } else if (msg.id === reqIds.states) {
              const next: Record<string, HaEntity> = {}
              for (const st of msg.result) {
                next[st.entity_id] = {
                  ...st,
                  area_id: entityAreaMapRef.current[st.entity_id] || null,
                }
              }
              setEntities(next)
            }
          } else if (msg.type === "event" && msg.event?.event_type === "state_changed") {
            const ns = msg.event?.data?.new_state
            if (ns?.entity_id) {
              setEntities((prev) => ({
                ...prev,
                [ns.entity_id]: {
                  ...ns,
                  area_id: entityAreaMapRef.current[ns.entity_id] || prev[ns.entity_id]?.area_id || null,
                },
              }))
            }
          }
        } catch {
          // ignore malformed frame
        }
      }

      ws.onclose = () => {
        if (wsRef.current !== ws) return
        wsRef.current = null
        if (typeof document !== "undefined" && document.hidden) {
          setConnState("offline")
          return
        }
        setConnState("reconnecting")
        const delay = Math.min(30_000, backoffRef.current)
        backoffRef.current = Math.min(30_000, backoffRef.current * 1.8)
        reconnectTimerRef.current = setTimeout(() => connectLive(cfg), delay)
      }

      ws.onerror = () => {
        setConnState("offline")
      }
    },
    [closeSocket]
  )

  // Connect while mounted & visible; close immediately when tab is hidden or unmounted (zero background traffic)
  useEffect(() => {
    if (!config) return
    connectLive(config)
    const onVis = () => {
      if (document.hidden) {
        closeSocket()
      } else {
        connectLive(config)
      }
    }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      document.removeEventListener("visibilitychange", onVis)
      closeSocket()
    }
  }, [config, connectLive, closeSocket])

  // Tablet Mode clock + Wake Lock + Night dim timer
  useEffect(() => {
    if (!tabletMode) {
      setDimmed(false)
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      wakeLockRef.current?.release?.().catch?.(() => {})
      wakeLockRef.current = null
      return
    }
    const tick = () => setClockText(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))
    tick()
    const iv = setInterval(tick, 30_000)

    if ((navigator as any).wakeLock?.request) {
      ;(navigator as any).wakeLock
        .request("screen")
        .then((wl: any) => {
          wakeLockRef.current = wl
        })
        .catch(() => {})
    }

    const resetIdle = () => {
      setDimmed(false)
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      const ms = ((config?.nightDimSeconds || 180) * 1000)
      idleTimerRef.current = setTimeout(() => setDimmed(true), ms)
    }
    resetIdle()
    window.addEventListener("pointerdown", resetIdle)
    return () => {
      clearInterval(iv)
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      window.removeEventListener("pointerdown", resetIdle)
      wakeLockRef.current?.release?.().catch?.(() => {})
    }
  }, [tabletMode, config?.nightDimSeconds])

  const enterTabletMode = () => {
    setTabletMode(true)
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  const exitTabletMode = () => {
    setTabletMode(false)
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {})
    }
  }

  const handleTestAndSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setTesting(true)
    setDiagnostic(null)
    const normUrl = normalizeHaUrl(urlInput)
    const diag = await testHaConnection(normUrl, tokenInput.trim())
    setDiagnostic(diag)
    setTesting(false)
    if (diag.kind === "ok") {
      const nextCfg: HaConfig = { url: normUrl, token: tokenInput.trim(), nightDimSeconds: config?.nightDimSeconds || 180 }
      saveHaConfig(nextCfg)
      setConfig(nextCfg)
      setShowConnect(false)
      toast.success("Home Assistant connected (saved on this device only)")
    }
  }

  const handleDisconnect = () => {
    closeSocket()
    clearHaConfig()
    setConfig(null)
    setEntities({})
    setAreas([])
    setTokenInput("")
    setDiagnostic(null)
    setConnState("disconnected")
    setShowConnect(true)
    toast.success("Disconnected and token erased from this device")
  }

  const toggleFav = (entityId: string) => {
    const nextFavs = prefs.favorites.includes(entityId)
      ? prefs.favorites.filter((x) => x !== entityId)
      : [...prefs.favorites, entityId]
    const next = { ...prefs, favorites: nextFavs }
    setPrefs(next)
    saveHaPrefs(next)
  }

  const moveOrder = (entityId: string, dir: -1 | 1, visibleIds: string[]) => {
    const base = [...new Set([...prefs.order, ...visibleIds])]
    const idx = base.indexOf(entityId)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= base.length) return
    ;[base[idx], base[target]] = [base[target], base[idx]]
    const next = { ...prefs, order: base }
    setPrefs(next)
    saveHaPrefs(next)
  }

  const allEntityList = useMemo(() => Object.values(entities), [entities])
  const summary = useMemo(() => computeHaSummary(allEntityList), [allEntityList])
  const weatherEntity = useMemo(
    () => allEntityList.find((e) => getEntityDomain(e.entity_id) === "weather") || null,
    [allEntityList]
  )

  const filteredEntities = useMemo(() => {
    const rank = new Map(prefs.order.map((id, i) => [id, i]))
    return allEntityList
      .filter((e) => {
        if (selectedRoom === "favorites") return prefs.favorites.includes(e.entity_id)
        if (selectedRoom === "all") return true
        return e.area_id === selectedRoom
      })
      .sort((a, b) => (rank.get(a.entity_id) ?? 9999) - (rank.get(b.entity_id) ?? 9999))
  }, [allEntityList, selectedRoom, prefs])

  const pageProto = typeof window !== "undefined" ? window.location.protocol : "https:"
  const httpWarn = isHttpBlockedFromHttps(urlInput, pageProto)

  const handleActionWithSafety = (entity: HaEntity, domain: string, service: string, actionLabel: string) => {
    if (isConfirmationRequiredDomain(entity)) {
      setConfirmEntity({ entity, actionLabel, domain, service })
      return
    }
    sendService(domain, service, entity.entity_id)
  }

  // Render a single domain-aware entity tile
  const renderEntityTile = (e: HaEntity, idx: number, visibleIds: string[]) => {
    const dom = getEntityDomain(e.entity_id)
    const isUnavail = e.state === "unavailable" || e.state === "unknown"
    const isOn = e.state === "on"
    const isFav = prefs.favorites.includes(e.entity_id)
    const name = friendlyName(e)
    const tip = `${name} (${e.state})${e.last_changed ? ` · ${formatLastChanged(e.last_changed)}` : ""}`

    return (
      <div
        key={e.entity_id}
        className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-2.5 transition-all ${
          isUnavail
            ? "bg-slate-900/40 border-slate-800 opacity-55"
            : dom === "light" && isOn
              ? "bg-amber-500/10 border-amber-400/40"
              : dom === "lock" && e.state === "unlocked"
                ? "bg-rose-500/10 border-rose-500/40"
                : dom === "lock" && e.state === "locked"
                  ? "bg-emerald-500/10 border-emerald-500/35"
                  : "bg-slate-900 border-white/10"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <HealthTooltip content={tip}>
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  dom === "light" && isOn
                    ? "bg-amber-400/20 border-amber-300/50 text-amber-300"
                    : dom === "lock" && e.state === "unlocked"
                      ? "bg-rose-500/20 border-rose-400/50 text-rose-300"
                      : dom === "lock" && e.state === "locked"
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                        : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                {dom === "light" ? <Lightbulb className="h-4 w-4" /> :
                 dom === "fan" ? <Fan className="h-4 w-4" /> :
                 dom === "lock" ? (e.state === "locked" ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />) :
                 dom === "climate" ? <Thermometer className="h-4 w-4" /> :
                 dom === "cover" ? <Blinds className="h-4 w-4" /> :
                 dom === "media_player" ? <Music className="h-4 w-4" /> :
                 dom === "camera" ? <Camera className="h-4 w-4" /> :
                 dom === "weather" ? <CloudSun className="h-4 w-4" /> :
                 dom === "sensor" && e.attributes?.device_class === "battery" ? <Battery className="h-4 w-4" /> :
                 dom === "binary_sensor" ? <DoorOpen className="h-4 w-4" /> :
                 <Power className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black text-white truncate">{name}</div>
                <div className="text-[10px] text-slate-400 capitalize truncate">
                  {isUnavail ? "Unavailable" : e.state}
                  {e.attributes?.unit_of_measurement && !isUnavail ? ` ${e.attributes.unit_of_measurement}` : ""}
                </div>
              </div>
            </div>
          </HealthTooltip>

          <div className="flex items-center gap-0.5 shrink-0">
            <HealthTooltip content="Favorite this entity on this device.">
              <button type="button" onClick={() => toggleFav(e.entity_id)} aria-label={`Favorite ${name}`} className="h-7 w-7 rounded hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
                <Star className={`h-3.5 w-3.5 ${isFav ? "text-amber-400 fill-amber-400" : "text-slate-500"}`} />
              </button>
            </HealthTooltip>
            <button type="button" onClick={() => moveOrder(e.entity_id, -1, visibleIds)} disabled={idx === 0} aria-label="Move up" className="h-7 w-6 rounded hover:bg-white/10 disabled:opacity-25 inline-flex items-center justify-center cursor-pointer">
              <ArrowUp className="h-3 w-3" />
            </button>
            <button type="button" onClick={() => moveOrder(e.entity_id, 1, visibleIds)} disabled={idx === visibleIds.length - 1} aria-label="Move down" className="h-7 w-6 rounded hover:bg-white/10 disabled:opacity-25 inline-flex items-center justify-center cursor-pointer">
              <ArrowDown className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Domain Controls */}
        {!isUnavail && (
          <div className="space-y-2">
            {(dom === "light" || dom === "fan" || dom === "switch") && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => sendService(dom, isOn ? "turn_off" : "turn_on", e.entity_id)}
                  className={`flex-1 min-h-[38px] rounded-xl text-xs font-black cursor-pointer ${
                    isOn ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                  }`}
                >
                  {isOn ? "Turn Off" : "Turn On"}
                </button>
              </div>
            )}

            {dom === "light" && isOn && typeof e.attributes?.brightness === "number" && (
              <input
                type="range"
                min={1}
                max={255}
                defaultValue={e.attributes.brightness}
                aria-label={`${name} brightness`}
                onMouseUp={(ev) =>
                  sendService("light", "turn_on", e.entity_id, { brightness: Number((ev.target as HTMLInputElement).value) })
                }
                onTouchEnd={(ev) =>
                  sendService("light", "turn_on", e.entity_id, { brightness: Number((ev.target as HTMLInputElement).value) })
                }
                className="w-full accent-amber-400"
              />
            )}

            {dom === "lock" && (
              <button
                type="button"
                onClick={() =>
                  handleActionWithSafety(e, "lock", e.state === "locked" ? "unlock" : "lock", e.state === "locked" ? "Unlock" : "Lock")
                }
                className={`w-full min-h-[38px] rounded-xl text-xs font-black cursor-pointer ${
                  e.state === "locked" ? "bg-emerald-600/25 border border-emerald-400/40 text-emerald-200" : "bg-rose-600 text-white"
                }`}
              >
                {e.state === "locked" ? "Unlock (Confirm)" : "Lock"}
              </button>
            )}

            {dom === "cover" && (
              <div className="grid grid-cols-3 gap-1.5">
                <button type="button" onClick={() => handleActionWithSafety(e, "cover", "open_cover", "Open")} className="min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold cursor-pointer">Open</button>
                <button type="button" onClick={() => sendService("cover", "stop_cover", e.entity_id)} className="min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold cursor-pointer">Stop</button>
                <button type="button" onClick={() => handleActionWithSafety(e, "cover", "close_cover", "Close")} className="min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold cursor-pointer">Close</button>
              </div>
            )}

            {dom === "climate" && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => sendService("climate", "set_temperature", e.entity_id, { temperature: Number(e.attributes?.temperature || 70) - 1 })}
                  aria-label="Decrease target temperature"
                  className="h-9 w-12 rounded-xl bg-slate-800 font-black cursor-pointer"
                >
                  −
                </button>
                <div className="text-center">
                  <div className="text-sm font-black text-white">{e.attributes?.temperature ?? "—"}°</div>
                  <div className="text-[10px] text-slate-400">Now: {e.attributes?.current_temperature ?? "—"}°</div>
                </div>
                <button
                  type="button"
                  onClick={() => sendService("climate", "set_temperature", e.entity_id, { temperature: Number(e.attributes?.temperature || 70) + 1 })}
                  aria-label="Increase target temperature"
                  className="h-9 w-12 rounded-xl bg-slate-800 font-black cursor-pointer"
                >
                  +
                </button>
              </div>
            )}

            {dom === "media_player" && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => sendService("media_player", "media_play_pause", e.entity_id)}
                  className="flex-1 min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  {e.state === "playing" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{e.state === "playing" ? "Pause" : "Play"}</span>
                </button>
              </div>
            )}

            {dom === "camera" && config && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setCameraRefreshMap((prev) => ({ ...prev, [e.entity_id]: Date.now() }))}
                  className="w-full min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Tap for snapshot
                </button>
                {cameraRefreshMap[e.entity_id] && e.attributes?.entity_picture && (
                  <img
                    src={`${normalizeHaUrl(config.url)}${e.attributes.entity_picture}&ts=${cameraRefreshMap[e.entity_id]}`}
                    alt={name}
                    className="w-full rounded-xl border border-slate-700 object-cover max-h-40"
                  />
                )}
              </div>
            )}

            {(dom === "scene" || dom === "script") && (
              <button
                type="button"
                onClick={() => sendService(dom, "turn_on", e.entity_id)}
                className="w-full min-h-[38px] rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black text-white cursor-pointer"
              >
                Run
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const visibleIds = filteredEntities.map((e) => e.entity_id)

  // TABLET / WALL MODE (Full-screen, Wake Lock, clock/weather header, night dim)
  if (tabletMode) {
    return (
      <div
        data-slh-fullscreen="true"
        className={`fixed inset-0 z-[200] bg-slate-950 text-white p-4 sm:p-6 flex flex-col gap-4 overflow-y-auto transition-opacity duration-500 ${
          dimmed ? "opacity-20" : "opacity-100"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-4">
            <div className="text-2xl sm:text-4xl font-black tabular-nums">{clockText}</div>
            {weatherEntity && (
              <div className="text-sm text-sky-300 font-bold">
                {weatherEntity.attributes?.temperature}° · {weatherEntity.state}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={exitTabletMode}
            aria-label="Exit Tablet mode"
            className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Minimize2 className="h-4 w-4" /> Exit
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[{ id: "all", name: "All" }, { id: "favorites", name: "Favorites" }, ...areas.map((a) => ({ id: a.area_id, name: a.name }))].map((rm) => (
            <button
              key={rm.id}
              type="button"
              onClick={() => setSelectedRoom(rm.id)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-black shrink-0 cursor-pointer ${
                selectedRoom === rm.id ? "bg-blue-600 text-white" : "bg-slate-900 border border-slate-700 text-slate-300"
              }`}
            >
              {rm.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {filteredEntities.map((e, i) => renderEntityTile(e, i, visibleIds))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Status bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full border font-bold inline-flex items-center gap-1.5 ${
              connState === "connected"
                ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                : connState === "reconnecting" || connState === "connecting"
                  ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                  : "bg-slate-800 border-slate-700 text-slate-300"
            }`}
          >
            {connState === "connected" ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span className="capitalize">{connState}</span>
          </span>
          <span className="text-[11px] text-slate-400">Direct browser WebSocket · Zero Supabase egress</span>
        </div>

        <div className="flex items-center gap-1.5">
          {config && connState === "connected" && (
            <HealthTooltip content="Full-screen wall/tablet layout with clock, weather, and screen Wake Lock.">
              <button
                type="button"
                onClick={enterTabletMode}
                aria-label="Enter Tablet mode"
                className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" /> Tablet mode
              </button>
            </HealthTooltip>
          )}
          <HealthTooltip content="Edit Home Assistant address, token, or disconnect.">
            <button
              type="button"
              onClick={() => setShowConnect((v) => !v)}
              aria-label="Connection settings"
              className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" /> {showConnect ? "Hide setup" : "Connection"}
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Connect Screen */}
      {(showConnect || !config) && (
        <form onSubmit={handleTestAndSave} className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-white">Connect Home Assistant</h3>
            <button
              type="button"
              onClick={() => setShowSetupGuide((v) => !v)}
              className="text-sky-300 hover:text-sky-200 font-bold cursor-pointer"
            >
              {showSetupGuide ? "Hide guide" : "How to set this up"}
            </button>
          </div>

          {showSetupGuide && (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 space-y-1.5 leading-relaxed">
              <p><strong>1. Install HA &amp; SmartThings:</strong> Run Home Assistant locally or on a mini-PC/Pi, then add the official SmartThings integration.</p>
              <p><strong>2. HTTPS address:</strong> Use Nabu Casa, Tailscale Serve/Funnel, or Cloudflare Tunnel so your browser allows secure WebSockets from this HTTPS site.</p>
              <p><strong>3. Long-Lived Access Token:</strong> In HA open <em>Profile &gt; Security &gt; Long-lived access tokens</em> and create one. Stored ONLY in this browser&apos;s localStorage.</p>
              <p><strong>4. Alexa notes:</strong> HA can expose devices TO Alexa; Alexa Media Player can show Echo status. Alexa-only cloud devices may not appear.</p>
              <pre className="p-2 rounded bg-black/50 text-amber-200 overflow-x-auto">{buildCorsSnippet()}</pre>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-400 mb-1">Home Assistant Address (HTTPS required)</label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://your-ha.ui.nabu.casa"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
            {httpWarn && (
              <p className="mt-1 text-[11px] text-amber-300 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Browser blocks http:// URLs from an https:// site. Use Nabu Casa, Tailscale, or Cloudflare HTTPS.
              </p>
            )}
          </div>

          <div>
            <label className="block font-bold text-slate-400 mb-1">Long-Lived Access Token (this device only)</label>
            <div className="flex gap-2">
              <input
                type={showToken ? "text" : "password"}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste token from HA Profile > Security"
                className="flex-1 h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? "Hide token" : "Show token"}
                className="h-10 w-10 rounded-xl bg-slate-800 text-slate-200 inline-flex items-center justify-center cursor-pointer"
              >
                {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {diagnostic && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                diagnostic.kind === "ok"
                  ? "bg-emerald-500/10 border-emerald-400/40 text-emerald-200"
                  : "bg-rose-500/10 border-rose-500/40 text-rose-200"
              }`}
            >
              <div className="font-bold">{diagnostic.message}</div>
              {diagnostic.fix && <pre className="whitespace-pre-wrap text-[10px] opacity-90">{diagnostic.fix}</pre>}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            {config ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="h-10 px-3 rounded-xl bg-rose-950/60 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Disconnect and erase token
              </button>
            ) : <span />}
            <button
              type="submit"
              disabled={testing}
              className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black cursor-pointer disabled:opacity-50"
            >
              {testing ? "Testing..." : "Test connection & Save"}
            </button>
          </div>
        </form>
      )}

      {/* Dashboard */}
      {!config ? (
        <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-2">
          <Moon className="h-8 w-8 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-300">Connect Home Assistant to see your devices.</p>
        </div>
      ) : (
        <>
          {/* Summary Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
              <div className="text-[10px] text-slate-400 uppercase font-bold">Lights on</div>
              <div className="text-lg font-black text-amber-300">{summary.lightsOn}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
              <div className="text-[10px] text-slate-400 uppercase font-bold">Doors/Windows</div>
              <div className={`text-lg font-black ${summary.doorsOpen > 0 ? "text-rose-300" : "text-emerald-300"}`}>
                {summary.doorsOpen > 0 ? `${summary.doorsOpen} open` : "Closed"}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
              <div className="text-[10px] text-slate-400 uppercase font-bold">Locks</div>
              <div className={`text-lg font-black ${summary.locksUnlocked > 0 ? "text-rose-300" : "text-emerald-300"}`}>
                {summary.locksUnlocked > 0 ? `${summary.locksUnlocked} unlocked` : summary.locksLocked > 0 ? "Secure" : "—"}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
              <div className="text-[10px] text-slate-400 uppercase font-bold">Temp</div>
              <div className="text-lg font-black text-sky-300">{summary.temperature || "—"}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
              <div className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                <Zap className="h-3 w-3" /> Energy
              </div>
              <div className="text-lg font-black text-emerald-300">{summary.energyToday || "—"}</div>
            </div>
          </div>

          {/* Room selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[{ id: "all", name: `All (${allEntityList.length})` }, { id: "favorites", name: `Favorites (${prefs.favorites.length})` }, ...areas.map((a) => ({ id: a.area_id, name: a.name }))].map((rm) => (
              <button
                key={rm.id}
                type="button"
                onClick={() => setSelectedRoom(rm.id)}
                className={`min-h-[36px] px-3 rounded-full border font-bold shrink-0 cursor-pointer ${
                  selectedRoom === rm.id ? "bg-blue-600 border-blue-500 text-white" : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                {rm.name}
              </button>
            ))}
          </div>

          {/* Tiles */}
          {connState === "connecting" && allEntityList.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-28 rounded-2xl bg-slate-900/70 border border-slate-800 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredEntities.map((e, i) => renderEntityTile(e, i, visibleIds))}
            </div>
          )}
        </>
      )}

      {/* Safety Confirmation Modal for Locks / Garage / Alarm */}
      {confirmEntity && (
        <div className="fixed inset-0 z-[210] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0d111a] border border-rose-500/40 p-5 space-y-3 text-white">
            <h3 className="text-sm font-black flex items-center gap-2 text-rose-300">
              <ShieldAlert className="h-4 w-4" /> Confirm {confirmEntity.actionLabel}
            </h3>
            <p className="text-xs text-slate-300">
              Are you sure you want to <strong>{confirmEntity.actionLabel.toLowerCase()}</strong>{" "}
              <strong className="text-white">{friendlyName(confirmEntity.entity)}</strong>?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setConfirmEntity(null)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  sendService(confirmEntity.domain, confirmEntity.service, confirmEntity.entity.entity_id)
                  setConfirmEntity(null)
                }}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 font-black cursor-pointer"
              >
                Confirm {confirmEntity.actionLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
