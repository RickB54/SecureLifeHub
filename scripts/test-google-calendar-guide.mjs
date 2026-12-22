import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.cwd()

// Load real TypeScript logic via lightweight ts->mjs check or direct runtime import using node's ts strip
const guidePath = path.join(root, "lib", "google-calendar-guide.ts")
const guideMod = await import(pathToFileURL(guidePath).href)

const {
  DEFAULT_GCAL_GUIDE_CONFIG,
  SHORT_GCAL_TOOLTIP_TEXT,
  buildGoogleCalendarGuideContent,
  isGcalBannerDismissed,
  setGcalBannerDismissed,
} = guideMod

let passed = 0
function test(name, fn) {
  fn()
  console.log(`PASS: ${name}`)
  passed += 1
}

test("1. Default mode is published_unverified with exact short tooltip text", () => {
  assert.equal(DEFAULT_GCAL_GUIDE_CONFIG.mode, "published_unverified")
  assert.equal(DEFAULT_GCAL_GUIDE_CONFIG.contactForHelp, "Ask Rick")
  assert.equal(
    SHORT_GCAL_TOOLTIP_TEXT,
    "Connect your own Google Calendar. You may see a Google warning screen first. That is expected. Tap for the setup steps."
  )
})

test("2. Guide text adapts across published_unverified, testing, and verified modes", () => {
  const pub = buildGoogleCalendarGuideContent({
    mode: "published_unverified",
    appNameShownByGoogle: "My Family Hub",
    contactForHelp: "Text Rick",
  })
  assert.equal(pub.steps.length, 5)
  assert.ok(pub.steps[2].includes("Google hasn't verified this app"))
  assert.ok(pub.steps[2].includes("Go to My Family Hub (unsafe)"))
  assert.ok(pub.steps[2].includes("Text Rick"))
  assert.ok(pub.whyTheWarning && pub.whyTheWarning.includes("public review"))
  assert.ok(pub.troubleshooting.some((t) => t.issue.toLowerCase().includes("week")))

  const testing = buildGoogleCalendarGuideContent({
    mode: "testing",
    appNameShownByGoogle: "Secure Life Hub",
    contactForHelp: "Ask Rick",
  })
  assert.equal(testing.steps.length, 5)
  assert.ok(testing.modeNotice && testing.modeNotice.includes("once a week"))
  assert.ok(testing.steps[2].includes("tester"))
  assert.ok(testing.whyTheWarning && testing.whyTheWarning.includes("once a week"))

  const verified = buildGoogleCalendarGuideContent({
    mode: "verified",
    appNameShownByGoogle: "Secure Life Hub",
    contactForHelp: "Ask Rick",
  })
  assert.equal(verified.steps.length, 4, "Verified mode must hide the warning step")
  assert.equal(verified.whyTheWarning, null, "Verified mode must hide Why the warning?")
  assert.ok(
    !verified.steps.some((s) => s.includes("hasn't verified")),
    "Verified mode must not mention unverified warning"
  )
  assert.ok(
    !verified.troubleshooting.some((t) => t.issue.toLowerCase().includes("week")),
    "Verified mode must omit weekly testing-mode reconnect note"
  )
})

test("3. Banner dismissal persists per user on device", () => {
  const map = new Map()
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }

  assert.equal(isGcalBannerDismissed("user-a", mockStorage), false)
  assert.equal(isGcalBannerDismissed("user-b", mockStorage), false)

  setGcalBannerDismissed("user-a", true, mockStorage)
  assert.equal(isGcalBannerDismissed("user-a", mockStorage), true)
  assert.equal(isGcalBannerDismissed("user-b", mockStorage), false)

  setGcalBannerDismissed("user-a", false, mockStorage)
  assert.equal(isGcalBannerDismissed("user-a", mockStorage), false)
})

test("4. Calendar UI wiring, HealthTooltip usage, zero network calls in guide, and Help deep link", () => {
  const guideUiSrc = fs.readFileSync(
    path.join(root, "components", "google-calendar-setup-guide.tsx"),
    "utf8"
  )
  assert.ok(guideUiSrc.includes("HealthTooltip"), "Must use HealthTooltip")
  assert.ok(guideUiSrc.includes("Full steps"), "Tooltip must show Full steps")
  assert.ok(!/\bfetch\s*\(/.test(guideUiSrc), "Guide component must make zero fetch calls")
  assert.ok(!/\bsupabase\b/.test(guideUiSrc), "Guide component must make zero Supabase queries")

  const calSrc = fs.readFileSync(
    path.join(root, "components", "central-calendar-page.tsx"),
    "utf8"
  )
  assert.ok(
    calSrc.includes("!isConnected && canUseGoogleCalendar && !gcalBannerDismissed"),
    "Banner must show only for unconnected users who have not dismissed it"
  )
  assert.ok(
    (calSrc.match(/<GoogleCalendarHelpButton/g) || []).length >= 2,
    "Help 'i' icon must render for both connected and unconnected states"
  )
  assert.ok(calSrc.includes("<GoogleCalendarGuideModal"), "Must render full guide modal")

  const modalsSrc = fs.readFileSync(
    path.join(root, "components", "calendar-modals.tsx"),
    "utf8"
  )
  assert.ok(
    modalsSrc.includes('id="calendar-admin-guide-settings"') && modalsSrc.includes("{isAdmin && ("),
    "Admin guide settings must be gated behind isAdmin"
  )

  const helpSrc = fs.readFileSync(
    path.join(root, "components", "modals", "help-modal.tsx"),
    "utf8"
  )
  assert.ok(
    helpSrc.includes('id="help-google-calendar-setup"'),
    "Global Help modal must include #help-google-calendar-setup section"
  )

  const regSrc = fs.readFileSync(
    path.join(root, "lib", "module-registry.ts"),
    "utf8"
  )
  assert.ok(
    regSrc.includes('"google-calendar-setup": "calendar:google-calendar-setup"'),
    "Module registry must deep-link google-calendar-setup to calendar:google-calendar-setup"
  )
})

console.log(`\nAll ${passed} Google Calendar setup guide tests passed.`)
