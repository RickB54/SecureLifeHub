import test from "node:test"
import assert from "node:assert/strict"

import {
  FAVORITABLE_PAGES,
  getFavoritablePageById,
  getGroupedFavoritablePages,
  getSubPagesForParent,
  migrateFavoritesList,
  normalizeFavoriteId,
  resolveCurrentPageFavoriteId,
  resolveFavoriteItem,
} from "../lib/favoritable-pages.ts"

test("FAVORITABLE_PAGES has unique IDs and includes Pill Box and key sub-pages", () => {
  const seen = new Set()
  for (const page of FAVORITABLE_PAGES) {
    assert.ok(page.id.length > 0, "id must be non-empty")
    assert.ok(!seen.has(page.id), `duplicate favorite id: ${page.id}`)
    seen.add(page.id)
  }

  const pillbox = getFavoritablePageById("type-pillbox")
  assert.ok(pillbox, "Pill Box must be registered")
  assert.equal(pillbox.label, "Pill Box")
  assert.equal(pillbox.parentId, "type-health-records")
  assert.equal(pillbox.tooltip, "Health > Pill Box")
  assert.ok(pillbox.href.includes("tab=pillbox"), "Pill Box href must target tab=pillbox")
  assert.ok(pillbox.href.includes("door=today"), "Pill Box href should support door=today")

  const requiredIds = [
    "passwords",
    "security-audit",
    "generate-password",
    "type-medications",
    "type-pillbox",
    "health:appointments",
    "type-vitals",
    "type-lab-results",
    "type-health-issues",
    "type-condition-explorer",
    "health:correspondence",
    "type-visit-hub-referrals",
    "type-visit-hub-letters",
    "type-visit-hub-notes",
    "type-doctor-visit-hub",
    "ss:medicare",
    "ss:paperwork",
    "ss:cola",
    "type-tasks",
    "type-habits",
    "type-bills",
    "type-budget",
    "calendar",
    "type-ag-tracker",
  ]
  for (const id of requiredIds) {
    assert.ok(getFavoritablePageById(id), `expected favoritable page: ${id}`)
  }
})

test("normalizeFavoriteId maps legacy aliases without losing valid IDs", () => {
  assert.equal(normalizeFavoriteId("type-payment-cards"), "financial-cards")
  assert.equal(normalizeFavoriteId("health:meds"), "type-medications")
  assert.equal(normalizeFavoriteId("health:pillbox"), "type-pillbox")
  assert.equal(normalizeFavoriteId("pillbox"), "type-pillbox")
  assert.equal(normalizeFavoriteId("passwords"), "passwords")
  assert.equal(normalizeFavoriteId("retired-legacy-page"), "retired-legacy-page")
})

test("migrateFavoritesList merges dashboard favorites and legacy pinned shortcuts without loss or duplicates", () => {
  const existingDashboard = ["passwords", "type-payment-cards", "health:meds"]
  const legacyPinned = ["financial-cards", "type-medications", "pillbox", "ss:medicare", "old-removed-page"]

  const migrated = migrateFavoritesList(existingDashboard, legacyPinned)
  assert.deepEqual(migrated, [
    "passwords",
    "financial-cards",
    "type-medications",
    "type-pillbox",
    "ss:medicare",
    "old-removed-page",
  ])
})

test("resolveFavoriteItem distinguishes apps, sub-pages, and Unavailable removed pages", () => {
  const appFav = resolveFavoriteItem("passwords")
  assert.equal(appFav.isUnavailable, false)
  assert.equal(appFav.isSubPage, false)
  assert.equal(appFav.parentId, null)

  const subFav = resolveFavoriteItem("type-medications")
  assert.equal(subFav.isUnavailable, false)
  assert.equal(subFav.isSubPage, true)
  assert.equal(subFav.parentId, "type-health-records")
  assert.equal(subFav.tooltip, "Health > Meds")

  const missingFav = resolveFavoriteItem("deleted-old-module-xyz")
  assert.equal(missingFav.isUnavailable, true)
  assert.equal(missingFav.label, "Unavailable")
  assert.equal(missingFav.href, null)
})

test("resolveCurrentPageFavoriteId maps activePage and query params to exact sub-page IDs", () => {
  assert.equal(resolveCurrentPageFavoriteId("type-health-records", "pillbox"), "type-pillbox")
  assert.equal(resolveCurrentPageFavoriteId("type-health-records", "meds"), "type-medications")
  assert.equal(resolveCurrentPageFavoriteId("type-health-records", "appointments"), "health:appointments")
  assert.equal(resolveCurrentPageFavoriteId("type-health-records", null), "type-health-records")
  assert.equal(resolveCurrentPageFavoriteId("type-social-security", null, "medicare"), "ss:medicare")
  assert.equal(resolveCurrentPageFavoriteId("type-social-security", null, "documents"), "ss:paperwork")
  assert.equal(resolveCurrentPageFavoriteId("security-audit"), "security-audit")
  assert.equal(resolveCurrentPageFavoriteId("dashboard"), null)
})

test("getGroupedFavoritablePages groups parent apps with their sub-pages", () => {
  const groups = getGroupedFavoritablePages()
  const healthGroup = groups.find((g) => g.groupId === "type-health-records")
  assert.ok(healthGroup, "Health group must exist")
  assert.ok(
    healthGroup.items.some((item) => item.id === "type-pillbox"),
    "Health group must include Pill Box"
  )
  assert.ok(
    healthGroup.items.some((item) => item.id === "type-medications"),
    "Health group must include Meds"
  )
})

test("Auto is a top-level app with Registration & Docs and Maintenance Logs; Travel has no vehicle sub-pages", () => {
  const auto = resolveFavoriteItem("type-vehicles")
  assert.equal(auto.isUnavailable, false)
  assert.equal(auto.isSubPage, false)
  assert.equal(auto.label, "Auto")

  const autoSubs = getSubPagesForParent("type-vehicles").map((p) => p.id)
  assert.deepEqual(autoSubs, ["type-vehicle-docs", "type-maintenance"])

  const docs = resolveFavoriteItem("type-vehicle-docs")
  assert.equal(docs.parentId, "type-vehicles")
  assert.equal(docs.parentLabel, "Auto")
  assert.equal(docs.tooltip, "Auto > Registration & Docs")

  const maint = resolveFavoriteItem("type-maintenance")
  assert.equal(maint.parentId, "type-vehicles")
  assert.equal(maint.parentLabel, "Auto")
  assert.equal(maint.tooltip, "Auto > Maintenance Logs")

  const travelSubs = getSubPagesForParent("type-travel")
  assert.equal(travelSubs.length, 0, "Travel must no longer contain vehicle sub-pages")
})
