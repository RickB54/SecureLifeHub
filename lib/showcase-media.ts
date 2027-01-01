import { supabase } from "./supabase"
import { recordSyncStatus } from "./sync-status-registry"
import {
  mergeShowcasePageSettings,
  writeCachedAdminDefaults,
  type ShowcasePageSettings,
} from "./showcase-slideshow"

export type ShowcasePageKind = "memories" | "paintings"
export type ShowcaseSourceKind = "youtube" | "drive" | "photos" | "link"
export type ShowcaseCollectionKind = "playlist" | "album" | "slideshow"

export interface ShowcaseItem {
  id: string
  user_id: string
  page: ShowcasePageKind
  source: ShowcaseSourceKind
  source_id: string | null
  url: string
  title: string
  collection: string | null
  tags: string[]
  taken_at: string | null
  sort: number
  notes: string | null
  cover_url?: string | null
  updated_at: string
}

export interface ShowcaseCollection {
  id: string
  user_id: string
  page: ShowcasePageKind
  name: string
  kind: ShowcaseCollectionKind
  youtube_playlist_id: string | null
  cover_video_id?: string | null
  sort: number
  updated_at?: string
}

export interface StudioProfileSettings {
  studioName: string
  studioTagline: string
  websiteUrl: string
  contactUrl: string
  aboutUrl: string
  galleryUrl: string
  commissionsUrl: string
  youtubeUrl: string
  aboutHeadline: string
  aboutText: string
  showStudioHero: boolean
  showAboutCard: boolean
}

export interface ShowcasePlayerSettings {
  autoplay: boolean
  mute: boolean
  nocookie: boolean
  thumbQuality: "hqdefault" | "mqdefault" | "sddefault"
  itemsPerPage: number
  slideshowSeconds: number
  slideshowLoop: boolean
  allowedDomains: string[]
  studio: StudioProfileSettings
}

export const DEFAULT_STUDIO_PROFILE: StudioProfileSettings = {
  studioName: "Rick J Berube Art Studio",
  studioTagline:
    "Original Oil, Acrylic & Watercolor Paintings — Featured YouTube Playlists, Time-Lapses & Studio Gallery",
  websiteUrl: "https://rjbart.netlify.app/",
  contactUrl: "https://rjbart.netlify.app/contact",
  aboutUrl: "https://rjbart.netlify.app/about",
  galleryUrl: "https://rjbart.netlify.app/gallery",
  commissionsUrl: "https://rjbart.netlify.app/commissions",
  youtubeUrl: "https://www.youtube.com/@RickJBerubeArtStudio",
  aboutHeadline: "About Rick J Berube Art Studio",
  aboutText:
    "Explore painting time-lapses and tutorials organized by subject — Floral, Wildlife, Watercolor, Acrylic, Landscapes, Portraits, and more. Visit rjbart.netlify.app for original works, commissions, prints, and direct contact.",
  showStudioHero: true,
  showAboutCard: true,
}

export const SHOWCASE_SETTINGS_EVENT = "slh-showcase-settings-changed"

export const DEFAULT_ALLOWED_SHOWCASE_DOMAINS = [
  "youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "drive.google.com",
  "photos.google.com",
  "photos.app.goo.gl",
] as const

export const SHOWCASE_SETTINGS_LS_KEY = "slh_showcase_player_settings_v1"
export const SHOWCASE_CACHE_PREFIX = "slh_showcase_cache_v1_"
export const SHOWCASE_FAVS_PREFIX = "slh_showcase_favs_v1_"

const SHOWCASE_ITEM_COLS =
  "id,user_id,page,source,source_id,url,title,collection,tags,taken_at,sort,notes,cover_url,updated_at"
const SHOWCASE_COLLECTION_COLS =
  "id,user_id,page,name,kind,youtube_playlist_id,cover_video_id,sort,updated_at"

export function getDefaultShowcaseSettings(): ShowcasePlayerSettings {
  return {
    autoplay: false,
    mute: false,
    nocookie: true,
    thumbQuality: "hqdefault",
    itemsPerPage: 24,
    slideshowSeconds: 8,
    slideshowLoop: true,
    allowedDomains: [...DEFAULT_ALLOWED_SHOWCASE_DOMAINS],
    studio: { ...DEFAULT_STUDIO_PROFILE },
  }
}

export function loadShowcaseSettings(): ShowcasePlayerSettings {
  if (typeof window === "undefined") return getDefaultShowcaseSettings()
  try {
    const raw = JSON.parse(localStorage.getItem(SHOWCASE_SETTINGS_LS_KEY) || "null")
    if (!raw || typeof raw !== "object") return getDefaultShowcaseSettings()
    return {
      ...getDefaultShowcaseSettings(),
      ...raw,
      studio: {
        ...DEFAULT_STUDIO_PROFILE,
        ...(raw.studio && typeof raw.studio === "object" ? raw.studio : {}),
      },
      allowedDomains:
        Array.isArray(raw.allowedDomains) && raw.allowedDomains.length > 0
          ? raw.allowedDomains.map((d: any) => String(d).trim().toLowerCase()).filter(Boolean)
          : [...DEFAULT_ALLOWED_SHOWCASE_DOMAINS],
    }
  } catch {
    return getDefaultShowcaseSettings()
  }
}

export function saveShowcaseSettings(next: ShowcasePlayerSettings): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(SHOWCASE_SETTINGS_LS_KEY, JSON.stringify(next))
    window.dispatchEvent(new CustomEvent(SHOWCASE_SETTINGS_EVENT, { detail: next }))
  } catch {}
}

export function isHostAllowed(rawUrl: string, allowedDomains: readonly string[] = DEFAULT_ALLOWED_SHOWCASE_DOMAINS): boolean {
  try {
    const u = new URL(rawUrl.trim())
    if (u.protocol !== "https:" && u.protocol !== "http:") return false
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    return allowedDomains.some((d) => {
      const clean = d.toLowerCase().replace(/^www\./, "")
      return host === clean || host.endsWith(`.${clean}`)
    })
  } catch {
    return false
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const s = (input || "").trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s
  try {
    const u = new URL(s)
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0]
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v")
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v
      const parts = u.pathname.split("/").filter(Boolean)
      if ((parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") && parts[1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[1])) {
        return parts[1]
      }
    }
  } catch {}
  return null
}

export function extractYouTubePlaylistId(input: string): string | null {
  const s = (input || "").trim()
  if (/^(PL|UU|LL|FL|RD|OL)[a-zA-Z0-9_-]{8,}$/.test(s)) return s
  try {
    const u = new URL(s)
    const list = u.searchParams.get("list")
    return list && /^[a-zA-Z0-9_-]{8,}$/.test(list) ? list : null
  } catch {
    return null
  }
}

export function extractDriveFileId(input: string): string | null {
  const s = (input || "").trim()
  const m = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/)
  if (m) return m[1]
  try {
    const u = new URL(s)
    if (u.hostname.toLowerCase().includes("drive.google.com")) {
      const id = u.searchParams.get("id")
      if (id && /^[a-zA-Z0-9_-]{10,}$/.test(id)) return id
    }
  } catch {}
  return null
}

export function detectShowcaseUrl(
  rawInput: string,
  allowedDomains: readonly string[] = DEFAULT_ALLOWED_SHOWCASE_DOMAINS
): {
  ok: boolean
  reason?: string
  source: ShowcaseSourceKind
  source_id: string | null
  url: string
  playlist_id?: string | null
} {
  const trimmed = (rawInput || "").trim()
  if (!trimmed) return { ok: false, reason: "Empty URL", source: "link", source_id: null, url: "" }

  // Allow bare 11-char YouTube video IDs
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return {
      ok: true,
      source: "youtube",
      source_id: trimmed,
      url: `https://www.youtube.com/watch?v=${trimmed}`,
    }
  }

  if (!isHostAllowed(trimmed, allowedDomains)) {
    return { ok: false, reason: "Domain not in allowed whitelist", source: "link", source_id: null, url: trimmed }
  }

  const ytId = extractYouTubeVideoId(trimmed)
  if (ytId) {
    return {
      ok: true,
      source: "youtube",
      source_id: ytId,
      url: `https://www.youtube.com/watch?v=${ytId}`,
      playlist_id: extractYouTubePlaylistId(trimmed),
    }
  }

  const driveId = extractDriveFileId(trimmed)
  if (driveId) {
    return { ok: true, source: "drive", source_id: driveId, url: trimmed }
  }

  const lower = trimmed.toLowerCase()
  if (lower.includes("photos.google.com") || lower.includes("photos.app.goo.gl")) {
    return { ok: true, source: "photos", source_id: null, url: trimmed }
  }

  if (lower.includes("drive.google.com")) {
    return { ok: true, source: "drive", source_id: null, url: trimmed }
  }

  return { ok: true, source: "link", source_id: null, url: trimmed }
}

export function getYouTubeThumbUrl(videoId: string, quality: "hqdefault" | "mqdefault" | "sddefault" = "hqdefault"): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${quality}.jpg`
}

export function getYouTubeEmbedUrl(videoId: string, opts: { autoplay?: boolean; mute?: boolean; nocookie?: boolean; enableJsApi?: boolean } = {}): string {
  const host = opts.nocookie !== false ? "https://www.youtube-nocookie.com" : "https://www.youtube.com"
  const qs = new URLSearchParams()
  if (opts.autoplay) qs.set("autoplay", "1")
  if (opts.mute) qs.set("mute", "1")
  if (opts.enableJsApi) qs.set("enablejsapi", "1")
  qs.set("rel", "0")
  return `${host}/embed/${encodeURIComponent(videoId)}?${qs.toString()}`
}

export function getYouTubePlaylistEmbedUrl(playlistId: string, nocookie = true): string {
  const host = nocookie ? "https://www.youtube-nocookie.com" : "https://www.youtube.com"
  return `${host}/embed?listType=playlist&list=${encodeURIComponent(playlistId)}&rel=0`
}

export function getDrivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`
}

export function parsePastedShowcaseLines(
  text: string,
  page: ShowcasePageKind,
  existingIds: Set<string>,
  allowedDomains: readonly string[] = DEFAULT_ALLOWED_SHOWCASE_DOMAINS,
  defaultCollection: string | null = null
): {
  items: Omit<ShowcaseItem, "id" | "user_id" | "updated_at">[]
  skippedDuplicate: number
  rejectedHost: number
} {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const seen = new Set(existingIds)
  const items: Omit<ShowcaseItem, "id" | "user_id" | "updated_at">[] = []
  let skippedDuplicate = 0
  let rejectedHost = 0

  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split("|").map((p) => p.trim())
    const rawUrl = parts[0]
    const customTitle = parts[1] || ""
    const customCollection = parts[2] || defaultCollection || null
    const detected = detectShowcaseUrl(rawUrl, allowedDomains)
    if (!detected.ok) {
      rejectedHost++
      continue
    }
    if (page === "paintings" && detected.source !== "youtube") {
      rejectedHost++
      continue
    }
    const dedupeKey = detected.source_id ? `${detected.source}:${detected.source_id}` : detected.url
    if (seen.has(dedupeKey)) {
      skippedDuplicate++
      continue
    }
    seen.add(dedupeKey)
    items.push({
      page,
      source: detected.source,
      source_id: detected.source_id,
      url: detected.url,
      title: customTitle || (detected.source === "youtube" ? `YouTube ${detected.source_id}` : detected.url.slice(0, 60)),
      collection: customCollection,
      tags: [],
      taken_at: null,
      sort: i,
      notes: null,
      cover_url: null,
    })
  }
  return { items, skippedDuplicate, rejectedHost }
}

export function parseShowcaseCsv(
  csvText: string,
  page: ShowcasePageKind,
  existingIds: Set<string>,
  allowedDomains: readonly string[] = DEFAULT_ALLOWED_SHOWCASE_DOMAINS
): {
  items: Omit<ShowcaseItem, "id" | "user_id" | "updated_at">[]
  skippedDuplicate: number
  rejectedHost: number
} {
  const lines = String(csvText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return { items: [], skippedDuplicate: 0, rejectedHost: 0 }

  const splitRow = (row: string) => {
    const cols: string[] = []
    let cur = ""
    let inQ = false
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]
      if (ch === '"') {
        inQ = !inQ
      } else if (ch === "," && !inQ) {
        cols.push(cur.trim())
        cur = ""
      } else {
        cur += ch
      }
    }
    cols.push(cur.trim())
    return cols
  }

  const header = splitRow(lines[0]).map((h) => h.toLowerCase())
  const hasHeader = header.includes("url") || header.includes("title")
  const startIdx = hasHeader ? 1 : 0
  const urlIdx = hasHeader ? header.indexOf("url") : 0
  const titleIdx = hasHeader ? header.indexOf("title") : 1
  const colIdx = hasHeader ? header.indexOf("collection") : 2
  const dateIdx = hasHeader ? header.indexOf("date") : 3
  const tagsIdx = hasHeader ? header.indexOf("tags") : 4

  const seen = new Set(existingIds)
  const items: Omit<ShowcaseItem, "id" | "user_id" | "updated_at">[] = []
  let skippedDuplicate = 0
  let rejectedHost = 0

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitRow(lines[i])
    const rawUrl = cols[urlIdx >= 0 ? urlIdx : 0] || ""
    const detected = detectShowcaseUrl(rawUrl, allowedDomains)
    if (!detected.ok || (page === "paintings" && detected.source !== "youtube")) {
      rejectedHost++
      continue
    }
    const dedupeKey = detected.source_id ? `${detected.source}:${detected.source_id}` : detected.url
    if (seen.has(dedupeKey)) {
      skippedDuplicate++
      continue
    }
    seen.add(dedupeKey)
    const rawDate = dateIdx >= 0 ? cols[dateIdx] : ""
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate || "") ? rawDate : null
    const rawTags = tagsIdx >= 0 ? cols[tagsIdx] : ""
    const tags = rawTags ? rawTags.split(/[;|]/).map((t) => t.trim()).filter(Boolean) : []
    items.push({
      page,
      source: detected.source,
      source_id: detected.source_id,
      url: detected.url,
      title: (titleIdx >= 0 ? cols[titleIdx] : "") || (detected.source_id ? `YouTube ${detected.source_id}` : rawUrl.slice(0, 60)),
      collection: (colIdx >= 0 ? cols[colIdx] : "") || null,
      tags,
      taken_at: validDate,
      sort: i,
      notes: null,
      cover_url: null,
    })
  }
  return { items, skippedDuplicate, rejectedHost }
}

/** Keyless YouTube oEmbed title lookup in throttled batches (max 5 at a time, manual tap only). */
export async function fetchYouTubeTitlesBatch(
  videoIds: string[],
  onProgress?: (done: number, total: number) => void
): Promise<Record<string, string>> {
  const results: Record<string, string> = {}
  const unique = Array.from(new Set(videoIds.filter(Boolean)))
  const BATCH = 5
  let done = 0

  for (let i = 0; i < unique.length; i += BATCH) {
    const slice = unique.slice(i, i + BATCH)
    await Promise.all(
      slice.map(async (vid) => {
        try {
          const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`
          const res = await fetch(url)
          if (res.ok) {
            const data = await res.json()
            if (data?.title) results[vid] = String(data.title).slice(0, 140)
          }
        } catch {}
        done++
        onProgress?.(done, unique.length)
      })
    )
  }
  return results
}

// ---------- Local cache & local favorites ----------

export function readCachedShowcase(page: ShowcasePageKind): { items: ShowcaseItem[]; collections: ShowcaseCollection[] } | null {
  if (typeof window === "undefined") return null
  try {
    const raw = JSON.parse(localStorage.getItem(SHOWCASE_CACHE_PREFIX + page) || "null")
    if (raw && Array.isArray(raw.items)) {
      return { items: raw.items, collections: Array.isArray(raw.collections) ? raw.collections : [] }
    }
  } catch {}
  return null
}

export function writeCachedShowcase(page: ShowcasePageKind, items: ShowcaseItem[], collections: ShowcaseCollection[]): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(SHOWCASE_CACHE_PREFIX + page, JSON.stringify({ items, collections, savedAt: Date.now() }))
  } catch {}
}

export function loadLocalShowcaseFavorites(userId?: string | null): string[] {
  if (!userId || typeof window === "undefined") return []
  try {
    const raw = JSON.parse(localStorage.getItem(SHOWCASE_FAVS_PREFIX + userId) || "[]")
    return Array.isArray(raw) ? raw.map(String) : []
  } catch {
    return []
  }
}

export function toggleLocalShowcaseFavorite(userId: string | null | undefined, itemId: string): string[] {
  if (!userId || typeof window === "undefined") return []
  const curr = loadLocalShowcaseFavorites(userId)
  const next = curr.includes(itemId) ? curr.filter((x) => x !== itemId) : [...curr, itemId]
  try {
    localStorage.setItem(SHOWCASE_FAVS_PREFIX + userId, JSON.stringify(next))
  } catch {}
  return next
}

// ---------- Supabase minimal-egress operations (explicit columns, no select *, return=minimal on bulk) ----------

export async function loadShowcasePageData(page: ShowcasePageKind): Promise<{
  items: ShowcaseItem[]
  collections: ShowcaseCollection[]
  adminSettings?: ShowcasePageSettings | null
  error?: string
}> {
  const [itemsRes, initialColRes, settingsRes] = await Promise.all([
    supabase
      .from("showcase_items")
      .select(SHOWCASE_ITEM_COLS)
      .eq("page", page)
      .order("sort", { ascending: true })
      .order("updated_at", { ascending: false }),
    supabase
      .from("showcase_collections")
      .select(SHOWCASE_COLLECTION_COLS)
      .eq("page", page)
      .order("sort", { ascending: true }),
    supabase
      .from("showcase_settings")
      .select("page,settings,updated_at")
      .eq("page", page)
      .maybeSingle(),
  ])

  let colRes = initialColRes
  // Graceful fallback if cover_video_id migration hasn't been run yet
  if (colRes.error && /cover_video_id/i.test(colRes.error.message || "")) {
    colRes = (await supabase
      .from("showcase_collections")
      .select("id,user_id,page,name,kind,youtube_playlist_id,sort,updated_at")
      .eq("page", page)
      .order("sort", { ascending: true })) as typeof colRes
  }

  let adminSettings: ShowcasePageSettings | null = null
  if (!settingsRes.error && settingsRes.data?.settings && typeof settingsRes.data.settings === "object") {
    adminSettings = mergeShowcasePageSettings(page, settingsRes.data.settings as Partial<ShowcasePageSettings>)
    writeCachedAdminDefaults(page, adminSettings)
  }

  const err = itemsRes.error?.message || colRes.error?.message
  if (err) {
    recordSyncStatus(page, { ok: false, error: err, table: "showcase_items" })
    return { items: [], collections: [], adminSettings, error: err }
  }
  const items = (itemsRes.data || []) as ShowcaseItem[]
  const collections = (colRes.data || []) as ShowcaseCollection[]
  writeCachedShowcase(page, items, collections)
  recordSyncStatus(page, { ok: true, table: "showcase_items" })
  return { items, collections, adminSettings }
}

/**
 * Admin-only write of page defaults into showcase_settings (1 tiny row, return=minimal — no .select()).
 */
export async function saveAdminShowcaseSettingsToDb(
  page: ShowcasePageKind,
  settings: ShowcasePageSettings
): Promise<{ ok: boolean; error?: string }> {
  writeCachedAdminDefaults(page, settings)
  const { error } = await supabase
    .from("showcase_settings")
    .upsert(
      {
        page,
        settings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "page" }
    )
  if (!error && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SHOWCASE_SETTINGS_EVENT, { detail: { page, settings } }))
  }
  return { ok: !error, error: error?.message }
}

export async function bulkInsertShowcaseItems(
  userId: string,
  items: Omit<ShowcaseItem, "id" | "user_id" | "updated_at">[]
): Promise<{ ok: boolean; error?: string }> {
  if (items.length === 0) return { ok: true }
  const nowIso = new Date().toISOString()
  const rows = items.map((it) => ({ ...it, user_id: userId, updated_at: nowIso }))
  // Single batched insert with return=minimal (no .select())
  const { error } = await supabase.from("showcase_items").insert(rows)
  const page = items[0].page
  recordSyncStatus(page, { ok: !error, error: error?.message, table: "showcase_items" })
  return { ok: !error, error: error?.message }
}

export async function upsertShowcaseItem(
  userId: string,
  item: Partial<ShowcaseItem> & { page: ShowcasePageKind; source: ShowcaseSourceKind; url: string; title: string }
): Promise<{ ok: boolean; error?: string }> {
  const row = {
    ...item,
    user_id: userId,
    updated_at: new Date().toISOString(),
  }
  const { error } = item.id
    ? await supabase.from("showcase_items").update(row).eq("id", item.id).eq("user_id", userId)
    : await supabase.from("showcase_items").insert(row)
  recordSyncStatus(item.page, { ok: !error, error: error?.message, table: "showcase_items" })
  return { ok: !error, error: error?.message }
}

export async function deleteShowcaseItems(userId: string, ids: string[], page: ShowcasePageKind): Promise<boolean> {
  if (ids.length === 0) return true
  const { error } = await supabase.from("showcase_items").delete().in("id", ids).eq("user_id", userId)
  recordSyncStatus(page, { ok: !error, error: error?.message, table: "showcase_items" })
  return !error
}

export async function upsertShowcaseCollection(
  userId: string,
  col: Partial<ShowcaseCollection> & { page: ShowcasePageKind; name: string; kind: ShowcaseCollectionKind }
): Promise<{ ok: boolean; error?: string }> {
  const row = {
    ...col,
    user_id: userId,
    updated_at: new Date().toISOString(),
  }
  const { error } = col.id
    ? await supabase.from("showcase_collections").update(row).eq("id", col.id).eq("user_id", userId)
    : await supabase.from("showcase_collections").insert(row)
  recordSyncStatus(col.page, { ok: !error, error: error?.message, table: "showcase_collections" })
  return { ok: !error, error: error?.message }
}

export async function deleteShowcaseCollection(userId: string, id: string, page: ShowcasePageKind): Promise<boolean> {
  const { error } = await supabase.from("showcase_collections").delete().eq("id", id).eq("user_id", userId)
  recordSyncStatus(page, { ok: !error, error: error?.message, table: "showcase_collections" })
  return !error
}

export async function clearShowcasePageData(userId: string, page: ShowcasePageKind): Promise<boolean> {
  const [r1, r2] = await Promise.all([
    supabase.from("showcase_items").delete().eq("user_id", userId).eq("page", page),
    supabase.from("showcase_collections").delete().eq("user_id", userId).eq("page", page),
  ])
  writeCachedShowcase(page, [], [])
  return !r1.error && !r2.error
}

// ---------- Admin YouTube Playlist Sync (server-side Edge Function, zero API keys in browser) ----------

export interface SyncedPlaylistVideo {
  id: string
  title: string
  thumbnail_id: string
  published_at: string | null
  position: number
}

export interface PlaylistSyncDiffResult {
  upsertRows: Array<Omit<ShowcaseItem, "user_id" | "updated_at">>
  removedIds: string[]
  added: number
  updated: number
  removed: number
  firstVideoId: string | null
}

export const SHOWCASE_LAST_SYNCED_LS_KEY = "slh_showcase_playlist_last_synced_v1"

export function loadPlaylistLastSyncedMap(): Record<string, string> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(SHOWCASE_LAST_SYNCED_LS_KEY) || "{}")
    return raw && typeof raw === "object" ? (raw as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function savePlaylistLastSynced(key: string, iso: string): Record<string, string> {
  const map = loadPlaylistLastSyncedMap()
  map[key] = iso
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SHOWCASE_LAST_SYNCED_LS_KEY, JSON.stringify(map))
    } catch {}
  }
  return map
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16)
  })
}

/**
 * Pure merge helper for YouTube playlist sync.
 * - Dedupes incoming videos by video id.
 * - Preserves manual edits (custom title, order, tags, notes, date) when overwrite=false.
 * - Overwrites title, order, and date from YouTube when overwrite=true, and flags removed items.
 */
export function mergeSyncedPlaylistVideos(opts: {
  page: ShowcasePageKind
  collectionName: string
  existingItems: ShowcaseItem[]
  syncedVideos: SyncedPlaylistVideo[]
  overwrite?: boolean
}): PlaylistSyncDiffResult {
  const { page, collectionName, existingItems, syncedVideos, overwrite = false } = opts
  const inPlaylist = existingItems.filter((it) => (it.collection || "") === collectionName)
  const existingBySourceId = new Map<string, ShowcaseItem>()
  for (const it of inPlaylist) {
    if (it.source === "youtube" && it.source_id) {
      existingBySourceId.set(it.source_id, it)
    }
  }

  const seenIncoming = new Set<string>()
  const upsertRows: Array<Omit<ShowcaseItem, "user_id" | "updated_at">> = []
  let added = 0
  let updated = 0
  let firstVideoId: string | null = null

  for (let i = 0; i < syncedVideos.length; i++) {
    const v = syncedVideos[i]
    const vid = String(v.id || "").trim()
    if (!vid || seenIncoming.has(vid)) continue
    seenIncoming.add(vid)
    if (!firstVideoId) firstVideoId = vid

    const existing = existingBySourceId.get(vid)
    const position = typeof v.position === "number" ? v.position : i
    if (existing) {
      const nextTitle = overwrite
        ? v.title || existing.title
        : existing.title && !/^YouTube [a-zA-Z0-9_-]{11}$/.test(existing.title)
          ? existing.title
          : v.title || existing.title
      const nextSort = overwrite ? position : existing.sort
      const nextDate = overwrite ? v.published_at || existing.taken_at : existing.taken_at || v.published_at

      const changed =
        nextTitle !== existing.title ||
        nextSort !== existing.sort ||
        nextDate !== existing.taken_at

      if (changed) {
        updated++
        upsertRows.push({
          id: existing.id,
          page,
          source: "youtube",
          source_id: vid,
          url: existing.url || `https://www.youtube.com/watch?v=${vid}`,
          title: nextTitle,
          collection: collectionName,
          tags: existing.tags || [],
          taken_at: nextDate || null,
          sort: nextSort,
          notes: existing.notes || null,
          cover_url: existing.cover_url || null,
        })
      }
    } else {
      added++
      upsertRows.push({
        id: makeUuid(),
        page,
        source: "youtube",
        source_id: vid,
        url: `https://www.youtube.com/watch?v=${vid}`,
        title: v.title || `YouTube ${vid}`,
        collection: collectionName,
        tags: [],
        taken_at: v.published_at || null,
        sort: position,
        notes: null,
        cover_url: null,
      })
    }
  }

  const removedIds: string[] = []
  for (const it of inPlaylist) {
    if (it.source === "youtube" && it.source_id && !seenIncoming.has(it.source_id)) {
      removedIds.push(it.id)
    }
  }

  return {
    upsertRows,
    removedIds: overwrite ? removedIds : [],
    added,
    updated,
    removed: overwrite ? removedIds.length : 0,
    firstVideoId,
  }
}

export async function invokeYouTubePlaylistSync(playlistInput: string): Promise<{
  ok: boolean
  playlistId?: string
  videos?: SyncedPlaylistVideo[]
  syncedAt?: string
  error?: string
}> {
  try {
    const { data, error } = await supabase.functions.invoke("youtube-playlist-sync", {
      body: { playlistInput },
    })
    if (error) {
      return { ok: false, error: error.message || "Playlist sync failed" }
    }
    if (data?.error) {
      return { ok: false, error: String(data.error) }
    }
    return {
      ok: true,
      playlistId: String(data?.playlistId || ""),
      videos: Array.isArray(data?.videos) ? (data.videos as SyncedPlaylistVideo[]) : [],
      syncedAt: String(data?.syncedAt || new Date().toISOString()),
    }
  } catch (err: any) {
    return { ok: false, error: err?.message || "Could not reach youtube-playlist-sync Edge Function" }
  }
}

/**
 * Syncs ONE playlist via the admin-only Edge Function and persists metadata in ONE batched upsert (return=minimal).
 */
export async function syncPlaylistFromYouTube(opts: {
  userId: string
  page: ShowcasePageKind
  collection: ShowcaseCollection
  existingItems: ShowcaseItem[]
  overwrite?: boolean
}): Promise<{
  ok: boolean
  added: number
  updated: number
  removed: number
  totalVideos: number
  syncedAt: string
  error?: string
}> {
  const { userId, page, collection, existingItems, overwrite = false } = opts
  if (!collection.youtube_playlist_id) {
    return { ok: false, added: 0, updated: 0, removed: 0, totalVideos: 0, syncedAt: "", error: "No YouTube playlist URL/ID set." }
  }

  const edgeRes = await invokeYouTubePlaylistSync(collection.youtube_playlist_id)
  if (!edgeRes.ok || !edgeRes.videos) {
    return {
      ok: false,
      added: 0,
      updated: 0,
      removed: 0,
      totalVideos: 0,
      syncedAt: "",
      error: edgeRes.error || "Sync failed",
    }
  }

  const diff = mergeSyncedPlaylistVideos({
    page,
    collectionName: collection.name,
    existingItems,
    syncedVideos: edgeRes.videos,
    overwrite,
  })

  const nowIso = edgeRes.syncedAt || new Date().toISOString()

  // ONE batched upsert (return=minimal — no .select())
  if (diff.upsertRows.length > 0) {
    const payload = diff.upsertRows.map((r) => ({
      ...r,
      user_id: userId,
      updated_at: nowIso,
    }))
    const { error } = await supabase
      .from("showcase_items")
      .upsert(payload, { onConflict: "id" })
    if (error) {
      recordSyncStatus(page, { ok: false, error: error.message, table: "showcase_items" })
      return { ok: false, added: 0, updated: 0, removed: 0, totalVideos: 0, syncedAt: nowIso, error: error.message }
    }
  }

  // Only delete removed videos when overwrite=true
  if (diff.removedIds.length > 0) {
    await supabase.from("showcase_items").delete().in("id", diff.removedIds).eq("user_id", userId)
  }

  // Update cover_video_id if unset (or overwrite=true)
  if (diff.firstVideoId && (!collection.cover_video_id || overwrite)) {
    await supabase
      .from("showcase_collections")
      .update({ cover_video_id: diff.firstVideoId, updated_at: nowIso })
      .eq("id", collection.id)
      .eq("user_id", userId)
  }

  savePlaylistLastSynced(collection.id, nowIso)
  recordSyncStatus(page, { ok: true, table: "showcase_items" })

  return {
    ok: true,
    added: diff.added,
    updated: diff.updated,
    removed: diff.removed,
    totalVideos: edgeRes.videos.length,
    syncedAt: nowIso,
  }
}
