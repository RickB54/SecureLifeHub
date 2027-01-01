// Pure TypeScript settings, slideshow playback policy, and localStorage-only resume engine
// for Memories & Paintings. Zero React/Supabase imports so unit tests run directly against real code.

export type ShowcasePageKind = "memories" | "paintings"
export type ShowcaseVideoBehavior = "finish" | "skip_after" | "timer"
export type ShowcaseTransition = "none" | "fade" | "slide"
export type ShowcaseSettingsSectionKey =
  | "slideshow"
  | "video"
  | "display"
  | "playlists"
  | "studio"
  | "memories"

export interface SlideshowSectionSettings {
  secondsPerSlide: number // 2..60, default 5
  transition: ShowcaseTransition
  transitionSpeedMs: 250 | 450 | 700
  shuffle: boolean
  loop: boolean
  showTitles: boolean
  videoBehavior: ShowcaseVideoBehavior // default: "finish"
  videoSkipSeconds: 15 | 30 | 60 | 120 // default: 30
  rememberPosition: boolean // default: true
  autoResume: boolean // default: false
  startFrom: "first" | "random"
  includedPlaylists: string[] // empty = all playlists
}

export interface VideoSetupSectionSettings {
  autoplay: boolean
  mute: boolean
  nocookie: boolean
  startTime: number
  relatedOff: boolean
  playlistPlayMode: "grid" | "embed"
  qualityHint: "auto" | "hd720" | "hd1080" | "medium"
  allowedDomains: string[]
}

export interface DisplaySectionSettings {
  gridColumns: "auto" | 2 | 3 | 4 | 5 | 6
  thumbSize: "compact" | "normal" | "large"
  thumbQuality: "hqdefault" | "mqdefault" | "sddefault"
  aspectRatio: "16:9" | "4:3" | "1:1"
  itemsPerPage: number
  cardStyle: "elevated" | "minimal" | "bordered"
  showCounts: boolean
  showDates: boolean
  showTitles: boolean
  sortDefault: "manual" | "newest" | "oldest" | "az"
  accent: "fuchsia" | "amber" | "cyan" | "emerald"
}

export interface PlaylistsSectionSettings {
  orderMode: "manual" | "az" | "count"
  coverChoice: "first" | "custom"
  hiddenPlaylists: string[]
  overwriteOnSyncDefault: boolean
}

export interface StudioHeaderSectionSettings {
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
  showContactBtn: boolean
  showWebsiteBtn: boolean
  showGalleryBtn: boolean
  showCommissionsBtn: boolean
  showYouTubeBtn: boolean
}

export interface MemoriesOnlySectionSettings {
  enableDrive: boolean
  enablePhotos: boolean
  enableYouTube: boolean
  enableLinks: boolean
  defaultPrivate: boolean
  showMemorialCard: boolean
  memorialTitle: string
  memorialSubtitle: string
  memorialButtonLabel: string
  memorialUrl: string
  showMemorialOnPaintingsHeader: boolean
}

export function isValidMemorialHttpsUrl(url: string): boolean {
  const trimmed = (url || "").trim()
  if (!trimmed.toLowerCase().startsWith("https://")) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

export interface ShowcasePageSettings {
  slideshow: SlideshowSectionSettings
  video: VideoSetupSectionSettings
  display: DisplaySectionSettings
  playlists: PlaylistsSectionSettings
  studio: StudioHeaderSectionSettings
  memories: MemoriesOnlySectionSettings
}

export interface ViewerLocalOverrides {
  secondsPerSlide?: number
  transition?: ShowcaseTransition
  transitionSpeedMs?: 250 | 450 | 700
  shuffle?: boolean
  loop?: boolean
  showTitles?: boolean
  videoBehavior?: ShowcaseVideoBehavior
  videoSkipSeconds?: 15 | 30 | 60 | 120
  rememberPosition?: boolean
  autoResume?: boolean
}

export const DEFAULT_ALLOWED_DOMAINS = [
  "youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "drive.google.com",
  "photos.google.com",
  "photos.app.goo.gl",
] as const

export const SLIDESHOW_HOW_IT_WORKS_TIPS = [
  "Videos play through before the slideshow moves on by itself. You can skip any video at any time with Next, or by tapping another video.",
  "Videos play all the way through before the next slide. Pausing a video makes the slideshow wait for you. Press Next to move on.",
  "The timer applies to pictures only.",
  "Your place is remembered on this device.",
  "Use the gear to change speed, shuffle and loop.",
] as const

export function getDefaultShowcasePageSettings(page: ShowcasePageKind = "paintings"): ShowcasePageSettings {
  return {
    slideshow: {
      secondsPerSlide: 5,
      transition: "fade",
      transitionSpeedMs: 450,
      shuffle: false,
      loop: true,
      showTitles: true,
      videoBehavior: "finish",
      videoSkipSeconds: 30,
      rememberPosition: true,
      autoResume: false,
      startFrom: "first",
      includedPlaylists: [],
    },
    video: {
      autoplay: false,
      mute: false,
      nocookie: true,
      startTime: 0,
      relatedOff: true,
      playlistPlayMode: "grid",
      qualityHint: "auto",
      allowedDomains: [...DEFAULT_ALLOWED_DOMAINS],
    },
    display: {
      gridColumns: "auto",
      thumbSize: "normal",
      thumbQuality: "hqdefault",
      aspectRatio: "16:9",
      itemsPerPage: 24,
      cardStyle: "elevated",
      showCounts: true,
      showDates: true,
      showTitles: true,
      sortDefault: page === "paintings" ? "newest" : "manual",
      accent: page === "paintings" ? "fuchsia" : "cyan",
    },
    playlists: {
      orderMode: "manual",
      coverChoice: "first",
      hiddenPlaylists: [],
      overwriteOnSyncDefault: false,
    },
    studio: {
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
      showContactBtn: true,
      showWebsiteBtn: true,
      showGalleryBtn: true,
      showCommissionsBtn: true,
      showYouTubeBtn: true,
    },
    memories: {
      enableDrive: true,
      enablePhotos: true,
      enableYouTube: true,
      enableLinks: true,
      defaultPrivate: true,
      showMemorialCard: true,
      memorialTitle: "In Memory",
      memorialSubtitle: "",
      memorialButtonLabel: "Open In Memory page",
      memorialUrl: "https://rjbart.netlify.app/memorial",
      showMemorialOnPaintingsHeader: false,
    },
  }
}

export function mergeShowcasePageSettings(
  page: ShowcasePageKind,
  partial?: Partial<ShowcasePageSettings> | null
): ShowcasePageSettings {
  const def = getDefaultShowcasePageSettings(page)
  if (!partial || typeof partial !== "object") return def
  return {
    slideshow: { ...def.slideshow, ...(partial.slideshow || {}) },
    video: {
      ...def.video,
      ...(partial.video || {}),
      allowedDomains:
        Array.isArray(partial.video?.allowedDomains) && partial.video.allowedDomains.length > 0
          ? partial.video.allowedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
          : def.video.allowedDomains,
    },
    display: { ...def.display, ...(partial.display || {}) },
    playlists: {
      ...def.playlists,
      ...(partial.playlists || {}),
      hiddenPlaylists: Array.isArray(partial.playlists?.hiddenPlaylists)
        ? partial.playlists.hiddenPlaylists.map(String)
        : def.playlists.hiddenPlaylists,
    },
    studio: (() => {
      const merged = { ...def.studio, ...(partial.studio || {}) }
      const rawYt = String(merged.youtubeUrl || "").trim().replace(/\/+$/, "").toLowerCase()
      if (!rawYt || rawYt === "https://www.youtube.com" || rawYt === "https://youtube.com" || rawYt === "http://www.youtube.com" || rawYt === "http://youtube.com") {
        merged.youtubeUrl = "https://www.youtube.com/@RickJBerubeArtStudio"
      }
      return merged
    })(),
    memories: { ...def.memories, ...(partial.memories || {}) },
  }
}

export function resolveEffectiveShowcaseSettings(
  page: ShowcasePageKind,
  adminDefaults?: Partial<ShowcasePageSettings> | null,
  viewerOverrides?: ViewerLocalOverrides | null
): ShowcasePageSettings {
  const base = mergeShowcasePageSettings(page, adminDefaults)
  if (!viewerOverrides || typeof viewerOverrides !== "object") return base
  return {
    ...base,
    slideshow: {
      ...base.slideshow,
      ...(viewerOverrides.secondsPerSlide !== undefined
        ? { secondsPerSlide: Math.min(60, Math.max(2, Number(viewerOverrides.secondsPerSlide) || 5)) }
        : {}),
      ...(viewerOverrides.transition !== undefined ? { transition: viewerOverrides.transition } : {}),
      ...(viewerOverrides.transitionSpeedMs !== undefined
        ? { transitionSpeedMs: viewerOverrides.transitionSpeedMs }
        : {}),
      ...(viewerOverrides.shuffle !== undefined ? { shuffle: Boolean(viewerOverrides.shuffle) } : {}),
      ...(viewerOverrides.loop !== undefined ? { loop: Boolean(viewerOverrides.loop) } : {}),
      ...(viewerOverrides.showTitles !== undefined ? { showTitles: Boolean(viewerOverrides.showTitles) } : {}),
      ...(viewerOverrides.videoBehavior !== undefined ? { videoBehavior: viewerOverrides.videoBehavior } : {}),
      ...(viewerOverrides.videoSkipSeconds !== undefined
        ? { videoSkipSeconds: viewerOverrides.videoSkipSeconds }
        : {}),
      ...(viewerOverrides.rememberPosition !== undefined
        ? { rememberPosition: Boolean(viewerOverrides.rememberPosition) }
        : {}),
      ...(viewerOverrides.autoResume !== undefined ? { autoResume: Boolean(viewerOverrides.autoResume) } : {}),
    },
  }
}

export function resetShowcaseSettingsSection(
  page: ShowcasePageKind,
  current: ShowcasePageSettings,
  section: ShowcaseSettingsSectionKey
): ShowcasePageSettings {
  const def = getDefaultShowcasePageSettings(page)
  return {
    ...current,
    [section]: def[section],
  }
}

// ---------- Pure Slideshow Playback Policy ----------

export interface SlideshowAdvanceDecision {
  /** Whether an automatic countdown timer should run right now */
  runTimer: boolean
  /** Milliseconds until auto-advance (null when waiting for ENDED or paused) */
  delayMs: number | null
  /** Safety timeout ms when waiting for ENDED (duration + 10s, or 2 hours if unknown) */
  safetyTimeoutMs: number | null
  /** Human-readable status hint */
  statusHint: string | null
}

export const UNKNOWN_VIDEO_SAFETY_MS = 2 * 60 * 60 * 1000 // 2 hours
export const ERROR_SKIP_DELAY_MS = 3000

export function computeSlideshowAdvancePolicy(opts: {
  isVideoSlide: boolean
  videoBehavior: ShowcaseVideoBehavior
  secondsPerSlide: number
  videoSkipSeconds: number
  isPaused: boolean
  isVideoPlaying: boolean
  isVideoPaused: boolean
  isVideoBuffering: boolean
  hasError: boolean
  videoDurationSec?: number | null
}): SlideshowAdvanceDecision {
  if (opts.hasError) {
    return {
      runTimer: true,
      delayMs: ERROR_SKIP_DELAY_MS,
      safetyTimeoutMs: null,
      statusHint: "Video unavailable — skipping in 3s...",
    }
  }

  // Pausing ALWAYS makes automatic advance wait with no time limit
  if (opts.isPaused || opts.isVideoPaused) {
    return {
      runTimer: false,
      delayMs: null,
      safetyTimeoutMs: null,
      statusHint: "Paused. Press Next when ready.",
    }
  }

  // Picture or thumbnail slide -> always uses seconds-per-slide timer
  if (!opts.isVideoSlide) {
    const sec = Math.min(60, Math.max(2, Number(opts.secondsPerSlide) || 5))
    return {
      runTimer: true,
      delayMs: sec * 1000,
      safetyTimeoutMs: null,
      statusHint: null,
    }
  }

  // Video slide modes
  if (opts.videoBehavior === "timer") {
    const sec = Math.min(60, Math.max(2, Number(opts.secondsPerSlide) || 5))
    return {
      runTimer: true,
      delayMs: sec * 1000,
      safetyTimeoutMs: null,
      statusHint: `Timer mode (${sec}s)`,
    }
  }

  if (opts.videoBehavior === "skip_after") {
    const sec = Math.max(5, Number(opts.videoSkipSeconds) || 30)
    return {
      runTimer: true,
      delayMs: sec * 1000,
      safetyTimeoutMs: null,
      statusHint: `Auto-skipping after ${sec}s`,
    }
  }

  // Default: "finish" — never advance while playing or buffering; advance only on ENDED
  const safetyMs =
    opts.videoDurationSec && opts.videoDurationSec > 0
      ? Math.round((opts.videoDurationSec + 10) * 1000)
      : UNKNOWN_VIDEO_SAFETY_MS

  return {
    runTimer: false,
    delayMs: null,
    safetyTimeoutMs: opts.isVideoPlaying || opts.isVideoBuffering ? safetyMs : null,
    statusHint: "Playing to end (press Next anytime to skip)",
  }
}

// ---------- Local-Only Resume Storage (ZERO Supabase writes, capped at 500 entries) ----------

export interface VideoResumeEntry {
  key: string
  page: ShowcasePageKind
  playlist: string
  videoId: string
  seconds: number
  duration: number
  updatedAt: number
}

export interface SlideshowBookmarkEntry {
  page: ShowcasePageKind
  playlist: string
  itemId: string
  index: number
  updatedAt: number
}

export interface ViewerResumeStore {
  videos: Record<string, VideoResumeEntry>
  bookmarks: Record<string, SlideshowBookmarkEntry>
}

export const MAX_RESUME_ENTRIES = 500
export const RESUME_STORE_PREFIX = "slh_showcase_resume_v1_"
export const VIEWER_OVERRIDES_PREFIX = "slh_showcase_viewer_overrides_v1_"
export const ADMIN_DEFAULTS_CACHE_PREFIX = "slh_showcase_admin_defaults_v1_"

export function buildVideoResumeKey(page: ShowcasePageKind, playlist: string, videoId: string): string {
  return `${page}::${playlist || "_all"}::${videoId}`
}

export function buildBookmarkKey(page: ShowcasePageKind, playlist: string): string {
  return `${page}::${playlist || "_all"}`
}

export function formatPlaybackTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`
}

export function pruneResumeVideos(
  videos: Record<string, VideoResumeEntry>,
  maxEntries: number = MAX_RESUME_ENTRIES
): Record<string, VideoResumeEntry> {
  const entries = Object.values(videos)
  if (entries.length <= maxEntries) return videos
  entries.sort((a, b) => b.updatedAt - a.updatedAt)
  const kept: Record<string, VideoResumeEntry> = {}
  for (const e of entries.slice(0, maxEntries)) {
    kept[e.key] = e
  }
  return kept
}

export function readResumeStore(userId: string | null | undefined, storage?: Storage | null): ViewerResumeStore {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return { videos: {}, bookmarks: {} }
  const key = RESUME_STORE_PREFIX + (userId || "anon")
  try {
    const raw = JSON.parse(store.getItem(key) || "null")
    if (raw && typeof raw === "object") {
      return {
        videos: raw.videos && typeof raw.videos === "object" ? raw.videos : {},
        bookmarks: raw.bookmarks && typeof raw.bookmarks === "object" ? raw.bookmarks : {},
      }
    }
  } catch {}
  return { videos: {}, bookmarks: {} }
}

export function writeResumeStore(
  userId: string | null | undefined,
  data: ViewerResumeStore,
  storage?: Storage | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return
  const key = RESUME_STORE_PREFIX + (userId || "anon")
  try {
    const pruned: ViewerResumeStore = {
      videos: pruneResumeVideos(data.videos, MAX_RESUME_ENTRIES),
      bookmarks: data.bookmarks,
    }
    store.setItem(key, JSON.stringify(pruned))
  } catch {}
}

export function saveVideoResumePosition(
  opts: {
    userId?: string | null
    page: ShowcasePageKind
    playlist: string
    videoId: string
    seconds: number
    duration?: number
    nowMs?: number
  },
  storage?: Storage | null
): void {
  const sec = Math.floor(opts.seconds || 0)
  if (sec < 3) return
  const dur = Math.floor(opts.duration || 0)
  // If within 3 seconds of the end, treat as finished and clear
  if (dur > 10 && sec >= dur - 3) {
    clearVideoResumePosition(opts, storage)
    return
  }
  const storeData = readResumeStore(opts.userId, storage)
  const k = buildVideoResumeKey(opts.page, opts.playlist, opts.videoId)
  storeData.videos[k] = {
    key: k,
    page: opts.page,
    playlist: opts.playlist || "_all",
    videoId: opts.videoId,
    seconds: sec,
    duration: dur,
    updatedAt: opts.nowMs ?? Date.now(),
  }
  writeResumeStore(opts.userId, storeData, storage)
}

export function getVideoResumePosition(
  opts: { userId?: string | null; page: ShowcasePageKind; playlist: string; videoId: string },
  storage?: Storage | null
): VideoResumeEntry | null {
  const storeData = readResumeStore(opts.userId, storage)
  const exact = storeData.videos[buildVideoResumeKey(opts.page, opts.playlist, opts.videoId)]
  if (exact) return exact
  // Fallback: match same page & videoId across playlists if exact playlist key absent
  const fallback = Object.values(storeData.videos).find(
    (v) => v.page === opts.page && v.videoId === opts.videoId
  )
  return fallback || null
}

export function clearVideoResumePosition(
  opts: { userId?: string | null; page: ShowcasePageKind; playlist: string; videoId: string },
  storage?: Storage | null
): void {
  const storeData = readResumeStore(opts.userId, storage)
  const k = buildVideoResumeKey(opts.page, opts.playlist, opts.videoId)
  delete storeData.videos[k]
  // Also clear any duplicate entries for the same video on this page
  for (const [ek, ev] of Object.entries(storeData.videos)) {
    if (ev.page === opts.page && ev.videoId === opts.videoId) {
      delete storeData.videos[ek]
    }
  }
  writeResumeStore(opts.userId, storeData, storage)
}

export function saveSlideshowBookmark(
  opts: {
    userId?: string | null
    page: ShowcasePageKind
    playlist: string
    itemId: string
    index: number
    nowMs?: number
  },
  storage?: Storage | null
): void {
  const storeData = readResumeStore(opts.userId, storage)
  const k = buildBookmarkKey(opts.page, opts.playlist)
  storeData.bookmarks[k] = {
    page: opts.page,
    playlist: opts.playlist || "_all",
    itemId: opts.itemId,
    index: opts.index,
    updatedAt: opts.nowMs ?? Date.now(),
  }
  writeResumeStore(opts.userId, storeData, storage)
}

export function getSlideshowBookmark(
  opts: { userId?: string | null; page: ShowcasePageKind; playlist: string },
  storage?: Storage | null
): SlideshowBookmarkEntry | null {
  const storeData = readResumeStore(opts.userId, storage)
  return storeData.bookmarks[buildBookmarkKey(opts.page, opts.playlist)] || null
}

export function clearAllViewerResumeProgress(
  userId: string | null | undefined,
  page?: ShowcasePageKind,
  storage?: Storage | null
): void {
  const storeData = readResumeStore(userId, storage)
  if (!page) {
    writeResumeStore(userId, { videos: {}, bookmarks: {} }, storage)
    return
  }
  for (const [k, v] of Object.entries(storeData.videos)) {
    if (v.page === page) delete storeData.videos[k]
  }
  for (const [k, b] of Object.entries(storeData.bookmarks)) {
    if (b.page === page) delete storeData.bookmarks[k]
  }
  writeResumeStore(userId, storeData, storage)
}

export function loadViewerLocalOverrides(
  page: ShowcasePageKind,
  userId?: string | null,
  storage?: Storage | null
): ViewerLocalOverrides {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return {}
  try {
    const raw = JSON.parse(store.getItem(`${VIEWER_OVERRIDES_PREFIX}${userId || "anon"}_${page}`) || "null")
    return raw && typeof raw === "object" ? (raw as ViewerLocalOverrides) : {}
  } catch {
    return {}
  }
}

export function saveViewerLocalOverrides(
  page: ShowcasePageKind,
  overrides: ViewerLocalOverrides,
  userId?: string | null,
  storage?: Storage | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return
  try {
    store.setItem(`${VIEWER_OVERRIDES_PREFIX}${userId || "anon"}_${page}`, JSON.stringify(overrides))
  } catch {}
}

export function readCachedAdminDefaults(
  page: ShowcasePageKind,
  storage?: Storage | null
): Partial<ShowcasePageSettings> | null {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return null
  try {
    const raw = JSON.parse(store.getItem(ADMIN_DEFAULTS_CACHE_PREFIX + page) || "null")
    return raw && typeof raw === "object" ? (raw as Partial<ShowcasePageSettings>) : null
  } catch {
    return null
  }
}

export function writeCachedAdminDefaults(
  page: ShowcasePageKind,
  settings: Partial<ShowcasePageSettings>,
  storage?: Storage | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return
  try {
    store.setItem(ADMIN_DEFAULTS_CACHE_PREFIX + page, JSON.stringify(settings))
  } catch {}
}
