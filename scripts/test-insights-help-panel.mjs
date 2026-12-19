import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

const root = process.cwd()

function readFile(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8")
}

// 1. Transpile and inspect INSIGHTS_HELP_SECTIONS from the real component source
const panelSrc = readFile("components/dashboard/InsightsHelpPanel.tsx")

assert.ok(!panelSrc.includes("help-modal"), "InsightsHelpPanel must not import or use help-modal")
assert.ok(!panelSrc.includes("HELP_PAGES"), "InsightsHelpPanel must not reference HELP_PAGES")
assert.ok(!panelSrc.includes("useRouter"), "InsightsHelpPanel must not use any router")
assert.ok(!panelSrc.includes("dispatchEvent"), "InsightsHelpPanel must not use window events")
assert.ok(!panelSrc.includes("location.hash"), "InsightsHelpPanel must not use URL hashes")
assert.ok(panelSrc.includes("Open full Help"), "InsightsHelpPanel must keep 'Open full Help' link")
assert.ok(panelSrc.includes("open an app first so it has data"), "Snapshots section must explain opening an app first")
assert.ok(panelSrc.includes("drag by the grip handle"), "Edit mode section must mention dragging by the grip handle")
assert.ok(panelSrc.includes('e.key === "Escape"'), "InsightsHelpPanel must handle Esc to close")
assert.ok(panelSrc.includes("document.body.style.overflow"), "InsightsHelpPanel must lock body scroll")
assert.ok(panelSrc.includes("scrollIntoView"), "InsightsHelpPanel must scroll target section into view")

// Extract and evaluate the real INSIGHTS_HELP_SECTIONS array via TypeScript transpile
const sectionsMatch = panelSrc.match(/export const INSIGHTS_HELP_SECTIONS[\s\S]*?^\]/m)
assert.ok(sectionsMatch, "Could not locate INSIGHTS_HELP_SECTIONS export")
const transpiled = ts.transpileModule(sectionsMatch[0].replace("export const ", "const ") + "\n;return INSIGHTS_HELP_SECTIONS;", {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText
const sections = new Function(transpiled)()

const requiredIds = [
  "overview",
  "add-widget",
  "edit-mode",
  "chart-styles",
  "privacy-levels",
  "per-app-options",
  "layouts-presets",
  "snapshots",
  "coming-up-settings",
  "dashboard-settings",
]

assert.equal(sections.length, requiredIds.length, `Expected ${requiredIds.length} sections, got ${sections.length}`)
const headingById = new Map()
for (const reqId of requiredIds) {
  const sec = sections.find((s) => s.id === reqId)
  assert.ok(sec, `Missing section id: ${reqId}`)
  assert.ok(sec.title && sec.title.length > 0, `Missing title for ${reqId}`)
  assert.ok(sec.body && sec.body.length > 0, `Missing body for ${reqId}`)
  assert.ok(sec.example && sec.example.startsWith("Example:"), `Missing short example for ${reqId}`)
  headingById.set(sec.id, sec.title)
}
console.log(`PASS 1: InsightsHelpPanel defines all ${sections.length} plain-text sections with examples (no router/global Help/events/hashes)`)

// 2. Verify every (?) trigger in InsightsSection.tsx and InsightsSettingsSection.tsx maps to a real section heading
const sectionSrc = readFile("components/dashboard/InsightsSection.tsx")
const settingsSrc = readFile("components/dashboard/InsightsSettingsSection.tsx")

const expectedTriggers = [
  { file: "InsightsSection.tsx", src: sectionSrc, testId: "insights-help-overview-btn", sectionId: "overview" },
  { file: "InsightsSection.tsx", src: sectionSrc, testId: "insights-help-edit-btn", sectionId: "edit-mode" },
  { file: "InsightsSection.tsx", src: sectionSrc, testId: "insights-help-add-widget-btn", sectionId: "add-widget" },
  { file: "InsightsSettingsSection.tsx", src: settingsSrc, testId: "insights-help-per-app-btn", sectionId: "per-app-options" },
  { file: "InsightsSettingsSection.tsx", src: settingsSrc, testId: "insights-help-coming-up-btn", sectionId: "coming-up-settings" },
]

for (const t of expectedTriggers) {
  const btnIdx = t.src.indexOf(`data-testid="${t.testId}"`)
  assert.ok(btnIdx !== -1, `Missing button data-testid="${t.testId}" in ${t.file}`)
  const snippet = t.src.slice(btnIdx, btnIdx + 240)
  const expectedCall = `openInsightsHelp("${t.sectionId}")`
  assert.ok(snippet.includes(expectedCall), `${t.testId} in ${t.file} must call ${expectedCall}`)
  assert.ok(headingById.has(t.sectionId), `Target section '${t.sectionId}' missing in InsightsHelpPanel`)
  console.log(`PASS trigger: ${t.file} [${t.testId}] -> "${t.sectionId}" ("${headingById.get(t.sectionId)}")`)
}

// 3. Verify no window events/URL hashes used to open help in Insights components
assert.ok(!sectionSrc.includes("onOpenHelp(\"dashboard-insights:"), "InsightsSection (?) buttons must open InsightsHelpPanel, not global Help route")
assert.ok(!sectionSrc.includes("dispatchEvent"), "InsightsSection must not use window events for help")
assert.ok(!settingsSrc.includes("dispatchEvent"), "InsightsSettingsSection must not use window events for help")
assert.ok(/Insights build:\s*[0-9a-f]{7,}/.test(settingsSrc), "InsightsSettingsSection must display 'Insights build: <short git hash>'")
console.log("PASS 3: Triggers use prop-driven state only & Insights build hash is present")

console.log("ALL INSIGHTS HELP PANEL TESTS PASSED.")
