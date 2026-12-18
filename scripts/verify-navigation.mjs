import fs from "node:fs"
import path from "node:path"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

let failures = 0
const assert = (cond, msg) => {
  if (!cond) {
    console.error(`FAIL: ${msg}`)
    failures++
  }
}

// 1. Static React rule check: no parent callback inside setState updater function
const scanDirs = ["components", "app"]
const walk = (dir) => {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walk(p))
    else if (/\.(tsx|ts)$/.test(ent.name)) out.push(p)
  }
  return out
}
const updaterCallbackRe = /set[A-Z]\w*\(\s*\(?\s*prev\s*\)?\s*=>\s*\{[^}]{0,400}\bon[A-Z]\w*\??\.\(/g
for (const d of scanDirs) {
  for (const file of walk(path.join(root, d))) {
    const text = fs.readFileSync(file, "utf8")
    if (updaterCallbackRe.test(text)) {
      assert(false, `Parent callback invoked inside setState updater in ${path.relative(root, file)}`)
    }
    updaterCallbackRe.lastIndex = 0
  }
}
console.log("CHECK 1: No parent callbacks inside setState updaters")

// 2. Extract all case "..." values from app/page.tsx
const appPageSrc = read("app/page.tsx")
const appCases = new Set([...appPageSrc.matchAll(/case\s+"([^"]+)":/g)].map((m) => m[1]))
const standaloneRoutes = new Set(["calendar", "doctor-visit-hub", "auth/extension-handoff"])

// 3. Extract valid Health tabs from components/health-records.tsx
const hrSrc = read("components/health-records.tsx")
const validMatch = hrSrc.match(/const valid = \[([^\]]+)\]/)
const validHealthTabs = new Set(
  validMatch ? [...validMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : []
)

// 4. Parse FAVORITABLE_PAGES IDs & hrefs
const favSrc = read("lib/favoritable-pages.ts")
const favEntries = []
for (const m of favSrc.matchAll(/(?:app|sub)\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,[^"]*"([^"]+)"/g)) {
  favEntries.push({ id: m[1], label: m[2], href: m[3] })
}

for (const entry of favEntries) {
  const u = new URL(entry.href, "http://local.slh")
  const page = u.searchParams.get("page") || u.pathname.replace(/^\//, "")
  const tab = u.searchParams.get("tab")
  assert(
    appCases.has(page) || standaloneRoutes.has(page),
    `FAVORITABLE_PAGES "${entry.id}" (${entry.label}) -> page "${page}" missing from app/page.tsx`
  )
  if (page === "type-health-records" && tab) {
    assert(
      validHealthTabs.has(tab),
      `FAVORITABLE_PAGES "${entry.id}" -> tab "${tab}" missing from health-records.tsx valid list`
    )
  }
}
console.log(`CHECK 2: Verified ${favEntries.length} FAVORITABLE_PAGES routes & tabs`)

// 5. Cross-check HEALTH_ROUTE_MAP tabs exist in health-records.tsx valid list
const hrmSrc = read("lib/health-route-map.ts")
const hrmTabs = [...hrmSrc.matchAll(/tabId:\s*"([^"]+)"/g)].map((m) => m[1])
for (const tab of hrmTabs) {
  assert(validHealthTabs.has(tab), `HEALTH_ROUTE_MAP tabId "${tab}" missing from health-records.tsx valid list`)
}
console.log(`CHECK 3: Verified ${hrmTabs.length} HEALTH_ROUTE_MAP tabIds`)

// 6. Cross-check sidebarSections vs FAVORITABLE_PAGES / SLH Menu
const sbSrc = read("lib/sidebar-config.tsx")
const sbIds = [...sbSrc.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]).filter((id) =>
  !["dashboard", "calendar", "secure-database", "social-security", "app-dev-journal", "vault", "healthFitness", "vehicles", "travel", "business", "assets", "media", "goals", "digitalLife", "settings"].includes(id)
)
const slhSrc = read("lib/slh-menu-config.ts")
const missingInSlh = sbIds.filter((id) => !slhSrc.includes(`"${id}"`))
const favIds = new Set(favEntries.map((e) => e.id))
const slhOnlyNotInSidebar = [...favIds].filter((id) => !sbIds.includes(id))

console.log(`CHECK 4: Sidebar IDs missing from SLH Menu: ${missingInSlh.length ? missingInSlh.join(", ") : "NONE"}`)
console.log(`INFO: Sub-pages in SLH Menu/Favorites not listed separately in legacy sidebar (${slhOnlyNotInSidebar.length}): ${slhOnlyNotInSidebar.slice(0, 12).join(", ")}${slhOnlyNotInSidebar.length > 12 ? ", ..." : ""}`)

// 7. Confirm no duplicate case "..." in app/page.tsx
const allCaseMatches = [...appPageSrc.matchAll(/case\s+"([^"]+)":/g)].map((m) => m[1])
const seen = new Set()
for (const c of allCaseMatches) {
  if (seen.has(c)) {
    assert(false, `Duplicate switch case "${c}" in app/page.tsx`)
  }
  seen.add(c)
}
console.log("CHECK 5: Zero duplicate switch cases in app/page.tsx")

if (failures > 0) {
  console.error(`\n${failures} navigation check(s) failed.`)
  process.exit(1)
}
console.log("\nALL NAVIGATION & HOOK-SAFETY CHECKS PASSED.")
