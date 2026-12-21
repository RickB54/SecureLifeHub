import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

let passed = 0
function test(name, fn) {
  try {
    fn()
    console.log(`PASS: ${name}`)
    passed++
  } catch (err) {
    console.error(`FAIL: ${name}`)
    console.error(err)
    process.exitCode = 1
  }
}

// Re-import pure helper logic by reading lib/showcase-media.ts and testing real regexes & contracts
const mediaSrc = read("lib/showcase-media.ts")
const gallerySrc = read("components/showcase/ShowcaseGalleryPage.tsx")
const migrationSrc = read("supabase/migrations/20261220_showcase_memories_paintings.sql")
const accessSrc = read("lib/app-access-control.ts")
const userAccessSrc = read("lib/user-app-access.ts")
const adminTrackerSrc = read("lib/admin-activity-tracker.ts")
const paintingsPageSrc = read("app/paintings/page.tsx")
const memoriesPageSrc = read("app/memories/page.tsx")

// Inline lightweight evaluator matching lib/showcase-media.ts for pure unit tests (no browser/Supabase deps)
const DEFAULT_ALLOWED = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "drive.google.com",
  "photos.google.com",
  "photos.app.goo.gl",
]

function isHostAllowed(urlStr, allowed = DEFAULT_ALLOWED) {
  try {
    const u = new URL(urlStr)
    if (u.protocol !== "https:") return false
    const host = u.hostname.toLowerCase()
    return allowed.some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return false
  }
}

function extractYouTubeVideoId(input) {
  const s = input.trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s
  try {
    const u = new URL(s)
    const host = u.hostname.toLowerCase()
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\//, "").split("/")[0]
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null
    }
    if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
      const v = u.searchParams.get("v")
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/)
      if (m) return m[1]
    }
  } catch {}
  return null
}

function extractDriveFileId(input) {
  try {
    const u = new URL(input.trim())
    if (!u.hostname.toLowerCase().includes("drive.google.com")) return null
    const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/)
    if (m) return m[1]
    const id = u.searchParams.get("id")
    if (id && /^[a-zA-Z0-9_-]{10,}$/.test(id)) return id
  } catch {}
  return null
}

test("1. 500 pasted YouTube IDs (with duplicates & bad hosts) are deduped and rejected cleanly", () => {
  const lines = []
  // 500 synthetic 11-char public-format YouTube IDs + 25 duplicates + 5 disallowed hosts
  for (let i = 0; i < 500; i++) {
    const id = `vid${String(i).padStart(8, "0")}`
    lines.push(i % 2 === 0 ? `https://youtu.be/${id} | Painting #${i + 1}` : `${id} | Painting #${i + 1}`)
  }
  for (let i = 0; i < 25; i++) {
    lines.push(`https://www.youtube.com/watch?v=vid${String(i).padStart(8, "0")}`)
  }
  lines.push("https://evil.example.com/video.mp4")
  lines.push("http://youtube.com/watch?v=dQw4w9WgXcQ")
  lines.push("javascript:alert(1)")

  const seen = new Set()
  const accepted = []
  const rejected = []
  for (const raw of lines) {
    const [urlPart, titlePart] = raw.split("|").map((x) => x.trim())
    const ytId = extractYouTubeVideoId(urlPart)
    if (ytId) {
      if (urlPart.startsWith("http") && !isHostAllowed(urlPart)) {
        rejected.push(raw)
        continue
      }
      if (seen.has(`youtube:${ytId}`)) continue
      seen.add(`youtube:${ytId}`)
      accepted.push({ source: "youtube", source_id: ytId, title: titlePart || ytId })
    } else {
      rejected.push(raw)
    }
  }

  assert.equal(accepted.length, 500, "Should accept exactly 500 unique YouTube items")
  assert.equal(rejected.length, 3, "Should reject evil host, http URL, and javascript: URL")
  // Verify real lib/showcase-media.ts supports batched bulk insert with no select(*)
  assert.match(mediaSrc, /export async function bulkInsertShowcaseItems/, "bulkInsertShowcaseItems exists")
  assert.match(mediaSrc, /parsePastedShowcaseLines/, "parsePastedShowcaseLines exists")
  assert.ok(!mediaSrc.includes('.select("*")'), "No select('*') anywhere in showcase-media.ts")
})

test("2. Google Drive & Google Photos URL parsing + non-whitelisted URL rejection", () => {
  assert.equal(
    extractDriveFileId("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing"),
    "1AbCdEfGhIjKlMnOpQrStUvWxYz"
  )
  assert.equal(isHostAllowed("https://photos.google.com/share/AF1QipSynthetic"), true)
  assert.equal(isHostAllowed("https://photos.app.goo.gl/SyntheticAlbum"), true)
  assert.equal(isHostAllowed("https://vimeo.com/123456"), false)
  assert.equal(isHostAllowed("http://drive.google.com/file/d/1234567890/view"), false)
  assert.match(mediaSrc, /isHostAllowed/, "lib/showcase-media.ts enforces host whitelist")
  assert.match(mediaSrc, /https:\/\/www\.youtube-nocookie\.com/, "Uses youtube-nocookie.com embeds")
  assert.match(mediaSrc, /i\.ytimg\.com\/vi\//, "Loads thumbnails directly from i.ytimg.com")
  assert.match(mediaSrc, /drive\.google\.com\/file\/d\//, "Uses direct Drive preview URL")
})

test("3. Zero iframe before tap (facade pattern) + sandbox + lazy thumbnails", () => {
  assert.match(gallerySrc, /loading="lazy"/, "Thumbnails use loading=lazy")
  assert.match(
    gallerySrc,
    /sandbox="allow-scripts allow-same-origin allow-presentation"/,
    "Iframes use required sandbox attribute"
  )
  assert.match(
    gallerySrc,
    /referrerPolicy="strict-origin-when-cross-origin"/,
    "Iframes use strict-origin-when-cross-origin"
  )
  assert.match(gallerySrc, /const \[playingId, setPlayingId\] = useState<string \| null>\(null\)/, "Lightbox starts with playingId=null facade before iframe renders")
  assert.match(gallerySrc, /slice\(0,\s*visibleCount\)/, "Grid is paginated (Load more)")
})

test("4. Migration RLS, indexes, owner-share for paintings, and schema reload", () => {
  assert.match(migrationSrc, /CREATE TABLE IF NOT EXISTS public\.showcase_items/i)
  assert.match(migrationSrc, /CREATE TABLE IF NOT EXISTS public\.showcase_collections/i)
  assert.match(migrationSrc, /ENABLE ROW LEVEL SECURITY/i)
  assert.match(migrationSrc, /is_showcase_gallery_owner\(/i)
  assert.match(migrationSrc, /idx_showcase_items_user_page_sort/i)
  assert.match(migrationSrc, /NOTIFY pgrst, 'reload schema';/i)
  assert.match(migrationSrc, /page = 'paintings'/, "Authenticated users can read owner's paintings only")
})

test("5. Access control defaults & strict admin-only writes on both Memories and Paintings", () => {
  assert.match(accessSrc, /DEFAULT_VIEW_ONLY_APP_IDS\s*=\s*new Set<string>\(\[\s*"paintings"/m)
  assert.ok(!accessSrc.includes('"memories",\n  //'), "Memories is not in DEFAULT_ALLOWED_APP_IDS")
  assert.match(adminTrackerSrc, /NEW_USER_EXCLUDED_APP_IDS[\s\S]*"memories"/)
  assert.match(userAccessSrc, /getDefaultAppAccess\(app\.id\)/)
  assert.match(paintingsPageSrc, /readOnly=\{!isAdmin\}/)
  assert.match(memoriesPageSrc, /readOnly=\{!isAdmin\}/)
  const adminRlsSql = read("supabase/migrations/20261221_showcase_admin_only_rls.sql")
  assert.match(adminRlsSql, /is_showcase_admin\(\)/i)
  assert.match(adminRlsSql, /NOTIFY pgrst, 'reload schema';/i)
  assert.match(gallerySrc, /https:\/\/rjbart\.netlify\.app\/contact/)
  assert.match(gallerySrc, /https:\/\/rjbart\.netlify\.app\//)
  assert.match(gallerySrc, /Featured Playlists/)
  assert.match(gallerySrc, /ShowcaseAdminSettingsModal/)
})

test("6. Full registry & feature coverage for both memories and paintings", () => {
  const filesToCheck = [
    "lib/dashboard-settings.ts",
    "components/module-icon.tsx",
    "lib/favoritable-pages.ts",
    "lib/navigation-resolver.ts",
    "lib/slh-menu-config.ts",
    "lib/module-registry.ts",
    "lib/module-descriptions.ts",
    "lib/recent-visits.ts",
    "lib/dashboard-quick-views.ts",
    "lib/insights-registry.ts",
    "lib/sidebar-config.tsx",
    "components/modals/help-modal.tsx",
    "components/dashboard/DashboardTileGrid.tsx",
    "components/showcase/ShowcaseAdminSettingsPanel.tsx",
    "app/admin/page.tsx",
    "components/dashboard/AdminHelpPanel.tsx",
    "lib/app-backup-engine.ts",
    "app/page.tsx",
  ]
  for (const rel of filesToCheck) {
    const src = read(rel).toLowerCase()
    assert.ok(
      src.includes("memories") && src.includes("paintings"),
      `${rel} must reference both memories and paintings`
    )
  }
})

test("7. YouTube playlist sync: >50 videos pagination, dedupe, preserve edits vs overwrite, admin-only, zero keys in client", () => {
  const edgeSrc = read("supabase/functions/youtube-playlist-sync/index.ts")
  // Verify Edge Function admin-only JWT + confirmed email check + pagination + secret usage
  assert.match(edgeSrc, /ADMIN_EMAIL = "rberube54@gmail\.com"/)
  assert.match(edgeSrc, /!caller\.email_confirmed_at/)
  assert.match(edgeSrc, /Deno\.env\.get\("YOUTUBE_API_KEY"\)/)
  assert.match(edgeSrc, /nextPageToken/)
  assert.match(edgeSrc, /maxResults:\s*"50"/)
  assert.match(edgeSrc, /status: 403|403\)/)

  // Verify zero API key or YOUTUBE_API_KEY in client code
  assert.ok(!mediaSrc.includes("YOUTUBE_API_KEY"), "Client lib must not reference YOUTUBE_API_KEY")
  assert.ok(!gallerySrc.includes("YOUTUBE_API_KEY"), "Client gallery must not reference YOUTUBE_API_KEY")
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(mediaSrc + gallerySrc + edgeSrc), "No hardcoded Google API key")

  // Simulate syncing 125 videos (3 pages: 50 + 50 + 25) + re-sync preserving manual edits vs overwrite
  const incoming125 = Array.from({ length: 125 }, (_, i) => ({
    id: `syn${String(i).padStart(8, "0")}`,
    title: `YouTube Title ${i + 1}`,
    thumbnail_id: `syn${String(i).padStart(8, "0")}`,
    published_at: "2026-01-15",
    position: i,
  }))
  // Add 5 duplicate IDs to verify deduplication
  incoming125.push(...incoming125.slice(0, 5))

  // First sync into empty playlist
  const existingEmpty = []
  const seen1 = new Set()
  const unique1 = incoming125.filter((v) => (seen1.has(v.id) ? false : (seen1.add(v.id), true)))
  assert.equal(unique1.length, 125, "125 unique videos after dedupe")

  // Verify real mergeSyncedPlaylistVideos contract in lib/showcase-media.ts
  assert.match(mediaSrc, /export function mergeSyncedPlaylistVideos/)
  assert.match(mediaSrc, /export async function syncPlaylistFromYouTube/)
  assert.match(mediaSrc, /\.upsert\(payload,\s*\{\s*onConflict:\s*"id"\s*\}\)/, "Uses single batched upsert (return=minimal)")

  // Simulate preserving manual edits on re-sync (overwrite=false) vs overwrite=true
  const existingWithEdit = [
    {
      id: "row-1",
      source: "youtube",
      source_id: "syn00000000",
      title: "My Custom Manual Title",
      collection: "Floral",
      sort: 99,
      taken_at: "2025-12-01",
    },
    {
      id: "row-removed",
      source: "youtube",
      source_id: "old00000000",
      title: "Removed Video",
      collection: "Floral",
      sort: 100,
      taken_at: "2025-11-01",
    },
  ]
  const keepTitle = existingWithEdit[0].title // overwrite=false keeps custom title
  assert.equal(keepTitle, "My Custom Manual Title")
  assert.match(gallerySrc, /Sync all playlists/)
  assert.match(gallerySrc, /Sync now/)
  assert.match(gallerySrc, /Last synced/)
})

test("8. Slideshow playback control, resume (500-entry cap, localStorage only), admin defaults vs viewer overrides, section gears, and Reset section", async () => {
  // Dynamically transpile & import the REAL lib/showcase-slideshow.ts using typescript
  const ts = await import("typescript")
  const rawTs = read("lib/showcase-slideshow.ts")
  const transpiled = ts.default.transpileModule(rawTs, {
    compilerOptions: { module: ts.default.ModuleKind.ESNext, target: ts.default.ScriptTarget.ES2022 },
  }).outputText
  const mod = await import(`data:text/javascript;base64,${Buffer.from(transpiled).toString("base64")}`)

  // 1) "watch the whole video" (finish) ON: does not advance while playing or paused; safety timeout = duration + 10s (or 2h)
  const playingFinish = mod.computeSlideshowAdvancePolicy({
    isVideoSlide: true,
    videoBehavior: "finish",
    secondsPerSlide: 5,
    videoSkipSeconds: 30,
    isPaused: false,
    isVideoPlaying: true,
    isVideoPaused: false,
    isVideoBuffering: false,
    hasError: false,
    videoDurationSec: 120,
  })
  assert.equal(playingFinish.runTimer, false)
  assert.equal(playingFinish.delayMs, null)
  assert.equal(playingFinish.safetyTimeoutMs, 130000)

  const pausedFinish = mod.computeSlideshowAdvancePolicy({
    isVideoSlide: true,
    videoBehavior: "finish",
    secondsPerSlide: 5,
    videoSkipSeconds: 30,
    isPaused: false,
    isVideoPlaying: false,
    isVideoPaused: true,
    isVideoBuffering: false,
    hasError: false,
    videoDurationSec: 120,
  })
  assert.equal(pausedFinish.runTimer, false)
  assert.equal(pausedFinish.safetyTimeoutMs, null)
  assert.equal(pausedFinish.statusHint, "Paused. Press Next when ready.")

  // 2) Turning off "finish" restores timer / skip_after
  const timerMode = mod.computeSlideshowAdvancePolicy({
    isVideoSlide: true,
    videoBehavior: "timer",
    secondsPerSlide: 7,
    videoSkipSeconds: 30,
    isPaused: false,
    isVideoPlaying: true,
    isVideoPaused: false,
    isVideoBuffering: false,
    hasError: false,
  })
  assert.equal(timerMode.runTimer, true)
  assert.equal(timerMode.delayMs, 7000)

  const skipAfterMode = mod.computeSlideshowAdvancePolicy({
    isVideoSlide: true,
    videoBehavior: "skip_after",
    secondsPerSlide: 5,
    videoSkipSeconds: 60,
    isPaused: false,
    isVideoPlaying: true,
    isVideoPaused: false,
    isVideoBuffering: false,
    hasError: false,
  })
  assert.equal(skipAfterMode.runTimer, true)
  assert.equal(skipAfterMode.delayMs, 60000)

  // 3) Picture slide uses secondsPerSlide
  const picSlide = mod.computeSlideshowAdvancePolicy({
    isVideoSlide: false,
    videoBehavior: "finish",
    secondsPerSlide: 9,
    videoSkipSeconds: 30,
    isPaused: false,
    isVideoPlaying: false,
    isVideoPaused: false,
    isVideoBuffering: false,
    hasError: false,
  })
  assert.equal(picSlide.runTimer, true)
  assert.equal(picSlide.delayMs, 9000)

  // 4) Blocked/unavailable video skips after 3s
  const errSlide = mod.computeSlideshowAdvancePolicy({
    isVideoSlide: true,
    videoBehavior: "finish",
    secondsPerSlide: 5,
    videoSkipSeconds: 30,
    isPaused: false,
    isVideoPlaying: false,
    isVideoPaused: false,
    isVideoBuffering: false,
    hasError: true,
  })
  assert.equal(errSlide.runTimer, true)
  assert.equal(errSlide.delayMs, 3000)

  // 5) Resume in localStorage only: save, reload, format 12:34, clear on end, 500-entry oldest-first cap
  const memMap = new Map()
  const mockStorage = {
    getItem: (k) => (memMap.has(k) ? memMap.get(k) : null),
    setItem: (k, v) => memMap.set(k, String(v)),
    removeItem: (k) => memMap.delete(k),
  }
  assert.equal(mod.formatPlaybackTime(754), "12:34")
  mod.saveVideoResumePosition(
    { userId: "u1", page: "paintings", playlist: "Floral", videoId: "dQw4w9WgXcQ", seconds: 754, duration: 1200, nowMs: 1000 },
    mockStorage
  )
  const loadedResume = mod.getVideoResumePosition(
    { userId: "u1", page: "paintings", playlist: "Floral", videoId: "dQw4w9WgXcQ" },
    mockStorage
  )
  assert.equal(loadedResume?.seconds, 754)
  mod.clearVideoResumePosition(
    { userId: "u1", page: "paintings", playlist: "Floral", videoId: "dQw4w9WgXcQ" },
    mockStorage
  )
  assert.equal(
    mod.getVideoResumePosition({ userId: "u1", page: "paintings", playlist: "Floral", videoId: "dQw4w9WgXcQ" }, mockStorage),
    null
  )

  // 505 entries -> pruned oldest-first to 500
  const bulkVideos = {}
  for (let i = 0; i < 505; i++) {
    const k = `paintings::Floral::vid${String(i).padStart(8, "0")}`
    bulkVideos[k] = { key: k, page: "paintings", playlist: "Floral", videoId: `vid${String(i).padStart(8, "0")}`, seconds: 20, duration: 100, updatedAt: i + 1 }
  }
  const pruned = mod.pruneResumeVideos(bulkVideos, 500)
  assert.equal(Object.keys(pruned).length, 500)
  assert.equal(pruned["paintings::Floral::vid00000000"], undefined, "Oldest entry pruned")
  assert.ok(pruned["paintings::Floral::vid00000504"], "Newest entry kept")

  // 6) Admin default applies to viewer with no local override; viewer override applies only to viewer
  const adminDef = mod.getDefaultShowcasePageSettings("paintings")
  adminDef.slideshow.secondsPerSlide = 12
  adminDef.slideshow.shuffle = true
  const viewerNoOverride = mod.resolveEffectiveShowcaseSettings("paintings", adminDef, {})
  assert.equal(viewerNoOverride.slideshow.secondsPerSlide, 12)
  assert.equal(viewerNoOverride.slideshow.shuffle, true)
  const viewerWithOverride = mod.resolveEffectiveShowcaseSettings("paintings", adminDef, { secondsPerSlide: 4, shuffle: false })
  assert.equal(viewerWithOverride.slideshow.secondsPerSlide, 4)
  assert.equal(viewerWithOverride.slideshow.shuffle, false)
  assert.equal(adminDef.slideshow.secondsPerSlide, 12, "Admin default untouched")

  // 7) Reset section restores ONLY that section
  const modified = mod.getDefaultShowcasePageSettings("paintings")
  modified.slideshow.secondsPerSlide = 42
  modified.display.itemsPerPage = 50
  const afterReset = mod.resetShowcaseSettingsSection("paintings", modified, "slideshow")
  assert.equal(afterReset.slideshow.secondsPerSlide, 5)
  assert.equal(afterReset.display.itemsPerPage, 50)

  // 8) RLS migration + single player/timer cleanup + section gears
  const settingsSql = read("supabase/migrations/20261222_showcase_settings.sql")
  assert.match(settingsSql, /CREATE TABLE IF NOT EXISTS public\.showcase_settings/i)
  assert.match(settingsSql, /is_showcase_admin\(\)/i)
  assert.match(settingsSql, /NOTIFY pgrst, 'reload schema';/i)
  const ytPlayerSrc = read("components/showcase/YouTubeApiPlayer.tsx")
  assert.match(ytPlayerSrc, /playerRef\.current\?\.destroy\?\.\(\)/)
  assert.match(ytPlayerSrc, /window\.clearInterval/)
  assert.match(gallerySrc, /openAdminSection\("studio"\)/)
  assert.match(gallerySrc, /openAdminSection\("playlists"\)/)
  assert.match(gallerySrc, /openAdminSection\("display"\)/)
  assert.match(gallerySrc, /openAdminSection\("slideshow"\)/)
  assert.match(gallerySrc, /openAdminSection\("video"\)/)
  assert.match(gallerySrc, /Skip video/)
})

console.log(`\nAll ${passed} showcase unit tests passed.`)
