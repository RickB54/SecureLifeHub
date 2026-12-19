// Pure TypeScript Home Assistant client & helpers.
// Zero Supabase, zero server proxy, zero polling. Token & URL live ONLY in this device's localStorage.
// Never logs URLs, tokens, or entity states.

export const HA_CONFIG_LS_KEY = "slh_ha_config_v1"
export const HA_PREFS_LS_KEY = "slh_ha_prefs_v1"

export interface HaConfig {
  url: string
  token: string
  nightDimSeconds?: number
}

export interface HaPrefs {
  favorites: string[]
  order: string[]
  showTodayChips: boolean
}

export interface HaEntity {
  entity_id: string
  state: string
  attributes: Record<string, any>
  last_changed?: string
  last_updated?: string
  area_id?: string | null
  device_id?: string | null
}

export interface HaArea {
  area_id: string
  name: string
}

export type HaConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting" | "offline" | "error"

export interface HaDiagnostic {
  kind: "ok" | "bad_token" | "unreachable" | "mixed_content" | "cors"
  message: string
  fix?: string
}

export interface HaSummary {
  lightsOn: number
  doorsOpen: number
  locksUnlocked: number
  locksLocked: number
  temperature: string | null
  energyToday: string | null
}

export function loadHaConfig(): HaConfig | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(HA_CONFIG_LS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.url !== "string" || typeof parsed.token !== "string") return null
    return {
      url: parsed.url.trim(),
      token: parsed.token.trim(),
      nightDimSeconds: typeof parsed.nightDimSeconds === "number" ? parsed.nightDimSeconds : 180,
    }
  } catch {
    return null
  }
}

export function saveHaConfig(cfg: HaConfig): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(HA_CONFIG_LS_KEY, JSON.stringify(cfg))
  } catch {}
}

export function clearHaConfig(): void {
  if (typeof window === "undefined") return
  try {
    localStorage.removeItem(HA_CONFIG_LS_KEY)
  } catch {}
}

export function loadHaPrefs(): HaPrefs {
  const def: HaPrefs = { favorites: [], order: [], showTodayChips: false }
  if (typeof window === "undefined") return def
  try {
    const raw = localStorage.getItem(HA_PREFS_LS_KEY)
    if (!raw) return def
    const parsed = JSON.parse(raw)
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((x: any) => typeof x === "string") : [],
      order: Array.isArray(parsed.order) ? parsed.order.filter((x: any) => typeof x === "string") : [],
      showTodayChips: Boolean(parsed.showTodayChips),
    }
  } catch {
    return def
  }
}

export function saveHaPrefs(prefs: HaPrefs): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(HA_PREFS_LS_KEY, JSON.stringify(prefs))
  } catch {}
}

export function normalizeHaUrl(raw: string): string {
  return String(raw || "").trim().replace(/\/+$/, "")
}

export function isHttpBlockedFromHttps(haUrl: string, pageProtocol = "https:"): boolean {
  const norm = normalizeHaUrl(haUrl).toLowerCase()
  return pageProtocol === "https:" && norm.startsWith("http://")
}

export function buildHaWsUrl(haUrl: string): string {
  const norm = normalizeHaUrl(haUrl)
  if (norm.startsWith("https://")) return `wss://${norm.slice(8)}/api/websocket`
  if (norm.startsWith("http://")) return `ws://${norm.slice(7)}/api/websocket`
  return `wss://${norm}/api/websocket`
}

export function buildCorsSnippet(origin?: string): string {
  const safeOrigin = origin || (typeof window !== "undefined" ? window.location.origin : "https://your-slh-site.example")
  return `http:\n  cors_allowed_origins:\n    - ${safeOrigin}`
}

export function getEntityDomain(entityId: string): string {
  return String(entityId || "").split(".")[0] || "unknown"
}

export function isConfirmationRequiredDomain(entity: HaEntity): boolean {
  const domain = getEntityDomain(entity.entity_id)
  if (domain === "lock" || domain === "alarm_control_panel") return true
  if (domain === "cover") {
    const cls = String(entity.attributes?.device_class || "").toLowerCase()
    return cls === "garage" || cls === "gate" || /garage|gate/i.test(entity.attributes?.friendly_name || entity.entity_id)
  }
  return false
}

export function buildServiceCallMessage(
  id: number,
  domain: string,
  service: string,
  entityId: string,
  serviceData?: Record<string, any>
) {
  return {
    id,
    type: "call_service",
    domain,
    service,
    target: { entity_id: entityId },
    service_data: serviceData || {},
  }
}

export function computeHaSummary(entities: HaEntity[]): HaSummary {
  let lightsOn = 0
  let doorsOpen = 0
  let locksUnlocked = 0
  let locksLocked = 0
  let temperature: string | null = null
  let energyToday: string | null = null

  for (const e of entities) {
    if (!e || e.state === "unavailable" || e.state === "unknown") continue
    const dom = getEntityDomain(e.entity_id)
    const cls = String(e.attributes?.device_class || "").toLowerCase()
    if (dom === "light" && e.state === "on") lightsOn++
    if (dom === "binary_sensor" && (cls === "door" || cls === "window" || cls === "garage_door") && e.state === "on") {
      doorsOpen++
    }
    if (dom === "lock") {
      if (e.state === "unlocked") locksUnlocked++
      else if (e.state === "locked") locksLocked++
    }
    if (!temperature && dom === "sensor" && cls === "temperature") {
      const unit = e.attributes?.unit_of_measurement || "°"
      temperature = `${e.state}${unit}`
    }
    if (!energyToday && dom === "sensor" && cls === "energy" && /today|daily/i.test(e.entity_id + " " + (e.attributes?.friendly_name || ""))) {
      const unit = e.attributes?.unit_of_measurement || "kWh"
      energyToday = `${e.state} ${unit}`
    }
  }
  return { lightsOn, doorsOpen, locksUnlocked, locksLocked, temperature, energyToday }
}

/**
 * One-shot WebSocket test to verify URL, mixed-content, and Long-Lived Access Token.
 * Closes immediately after auth_ok / auth_invalid.
 */
export async function testHaConnection(url: string, token: string): Promise<HaDiagnostic> {
  const norm = normalizeHaUrl(url)
  if (!norm || !token.trim()) {
    return { kind: "unreachable", message: "Enter both your Home Assistant URL and Long-Lived Access Token." }
  }
  const pageProto = typeof window !== "undefined" ? window.location.protocol : "https:"
  if (isHttpBlockedFromHttps(norm, pageProto)) {
    return {
      kind: "mixed_content",
      message: "Browser blocks http:// Home Assistant URLs from an https:// site.",
      fix: "Use an https:// URL via Nabu Casa, Tailscale Serve/Funnel, or Cloudflare Tunnel.",
    }
  }

  return new Promise((resolve) => {
    let settled = false
    const done = (diag: HaDiagnostic) => {
      if (settled) return
      settled = true
      try {
        ws.close()
      } catch {}
      resolve(diag)
    }

    let ws: WebSocket
    try {
      ws = new WebSocket(buildHaWsUrl(norm))
    } catch {
      return resolve({
        kind: "unreachable",
        message: "Could not open WebSocket connection to that address.",
        fix: `Check the URL format (https://your-ha-host). For CORS, add:\n${buildCorsSnippet()}`,
      })
    }

    const timer = setTimeout(() => {
      done({
        kind: "unreachable",
        message: "Connection timed out after 8 seconds.",
        fix: "Verify Home Assistant is running and reachable from this device.",
      })
    }, 8000)

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data || "{}"))
        if (msg.type === "auth_required") {
          ws.send(JSON.stringify({ type: "auth", access_token: token.trim() }))
        } else if (msg.type === "auth_ok") {
          clearTimeout(timer)
          done({ kind: "ok", message: `Connected (Home Assistant ${msg.ha_version || ""}).`.trim() })
        } else if (msg.type === "auth_invalid") {
          clearTimeout(timer)
          done({
            kind: "bad_token",
            message: "Wrong or expired Long-Lived Access Token.",
            fix: "In Home Assistant, open Profile > Security > Long-lived access tokens and create a new token.",
          })
        }
      } catch {
        clearTimeout(timer)
        done({ kind: "unreachable", message: "Unexpected response from Home Assistant." })
      }
    }

    ws.onerror = () => {
      clearTimeout(timer)
      done({
        kind: "cors",
        message: "Connection failed or was blocked by CORS / SSL.",
        fix: `Add this to configuration.yaml and restart HA:\n${buildCorsSnippet()}`,
      })
    }
  })
}
