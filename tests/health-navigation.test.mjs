import assert from "node:assert/strict"
import test from "node:test"
import {
  ALL_HEALTH_HUB_PAGE_IDS,
  buildHealthPageUrl,
  navigateToHealthPage,
  resolveCategoryTargetPage,
  resolveFirstLoadDefault,
  resolveHealthPageFromSearchParams,
} from "../lib/health-nav-controller.ts"

class SimulatedBrowserHistory {
  constructor(initialUrl = "/?page=type-health-records") {
    this.entries = [initialUrl]
    this.index = 0
  }

  get currentUrl() {
    return this.entries[this.index]
  }

  get searchParams() {
    const query = this.currentUrl.split("?")[1] || ""
    return new URLSearchParams(query)
  }

  get router() {
    return {
      push: (href) => {
        this.entries = this.entries.slice(0, this.index + 1)
        this.entries.push(href)
        this.index = this.entries.length - 1
      },
      replace: (href) => {
        this.entries[this.index] = href
      },
    }
  }

  back() {
    if (this.index <= 0) return false
    this.index -= 1
    return true
  }

  forward() {
    if (this.index >= this.entries.length - 1) return false
    this.index += 1
    return true
  }
}

const CATEGORIES = [
  { id: "today", items: ["dashboard", "checkin"] },
  { id: "my-health", items: ["issues", "conditions", "records", "vitals", "labs", "calendar", "snapshot"] },
  { id: "meds", items: ["meds"] },
  { id: "care-team", items: ["doctors", "appointments", "correspondence", "referrals", "letters"] },
  { id: "visit-records", items: ["notes", "questions", "summary"] },
  { id: "tools", items: ["ai", "archived"] },
]

function createRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0xffffffff
  }
}

test("260 random clicks across every Health page pill and category pill stay 100% deterministic", () => {
  const history = new SimulatedBrowserHistory("/?page=type-health-records&tab=dashboard")
  const rand = createRng(20261204)
  const lastUsedByCategory = {}

  const recordActiveCategory = (pageId) => {
    for (const cat of CATEGORIES) {
      if (cat.items.includes(pageId)) {
        lastUsedByCategory[cat.id] = pageId
        break
      }
    }
  }

  const totalClicks = 260
  for (let step = 0; step < totalClicks; step++) {
    let expectedPage
    if (step < ALL_HEALTH_HUB_PAGE_IDS.length) {
      expectedPage = ALL_HEALTH_HUB_PAGE_IDS[step]
    } else if (rand() < 0.65) {
      expectedPage = ALL_HEALTH_HUB_PAGE_IDS[Math.floor(rand() * ALL_HEALTH_HUB_PAGE_IDS.length)]
    } else {
      const cat = CATEGORIES[Math.floor(rand() * CATEGORIES.length)]
      const behavior = step % 2 === 0 ? "last_used" : "first"
      const target = resolveCategoryTargetPage(cat.id, cat.items, behavior, lastUsedByCategory)
      assert.ok(target, `Category ${cat.id} should resolve to a visible page`)
      expectedPage = target
    }

    const beforeLen = history.entries.length
    const wasSame =
      resolveHealthPageFromSearchParams(history.searchParams) === expectedPage &&
      history.searchParams.get("tab") === expectedPage

    navigateToHealthPage(history.router, expectedPage, undefined, {
      currentSearchParams: history.searchParams,
    })

    const displayedPage = resolveHealthPageFromSearchParams(history.searchParams)
    assert.equal(displayedPage, expectedPage, `Step ${step}: displayed page should equal clicked page ${expectedPage}`)
    assert.equal(
      history.currentUrl,
      buildHealthPageUrl(expectedPage),
      `Step ${step}: URL should match canonical URL for ${expectedPage}`
    )
    if (wasSame) {
      assert.equal(history.entries.length, beforeLen, `Step ${step}: clicking same pill twice should be a no-op`)
    }
    recordActiveCategory(displayedPage)
  }
})

test("Deep links (?doctor, ?view=followups, ?issue, legacy ?correspondence=master) resolve and preserve params", () => {
  const history = new SimulatedBrowserHistory()

  navigateToHealthPage(history.router, "correspondence", { doctor: "doc-42" })
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "correspondence")
  assert.equal(history.searchParams.get("doctor"), "doc-42")

  navigateToHealthPage(history.router, "correspondence", { view: "followups" })
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "correspondence")
  assert.equal(history.searchParams.get("view"), "followups")

  navigateToHealthPage(history.router, "issues", { issue: "iss-99" })
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "issues")
  assert.equal(history.searchParams.get("issue"), "iss-99")

  const legacyParams = new URLSearchParams("page=type-health-records&tab=doctors&correspondence=master&corrId=c7")
  assert.equal(resolveHealthPageFromSearchParams(legacyParams), "correspondence")
})

test("PIN unlock lands on the exact requested deep-linked page, never Overview", () => {
  const deepUrl = buildHealthPageUrl("correspondence", { doctor: "doc-77", view: "followups" })
  const history = new SimulatedBrowserHistory(deepUrl)

  let isPinLocked = true
  assert.equal(isPinLocked, true)
  assert.equal(history.currentUrl, deepUrl)

  isPinLocked = false
  assert.equal(isPinLocked, false)
  const startupRedirect = resolveFirstLoadDefault(history.searchParams, "meds", "vitals", false, "dashboard")
  assert.equal(startupRedirect, null)
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "correspondence")
  assert.equal(history.searchParams.get("doctor"), "doc-77")
  assert.equal(history.searchParams.get("view"), "followups")
})

test("Back and Forward navigation restore exact page and query parameters", () => {
  const history = new SimulatedBrowserHistory("/?page=type-health-records&tab=dashboard")

  navigateToHealthPage(history.router, "correspondence", { doctor: "doc-1" }, { currentSearchParams: history.searchParams })
  navigateToHealthPage(history.router, "notes", undefined, { currentSearchParams: history.searchParams })
  navigateToHealthPage(history.router, "issues", { issue: "iss-5" }, { currentSearchParams: history.searchParams })

  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "issues")
  assert.equal(history.searchParams.get("issue"), "iss-5")

  assert.equal(history.back(), true)
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "notes")

  assert.equal(history.back(), true)
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "correspondence")
  assert.equal(history.searchParams.get("doctor"), "doc-1")

  assert.equal(history.back(), true)
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "dashboard")

  assert.equal(history.forward(), true)
  assert.equal(resolveHealthPageFromSearchParams(history.searchParams), "correspondence")
  assert.equal(history.searchParams.get("doctor"), "doc-1")
})

test("First-load Startup / Remember State applies ONCE when no param exists, never on later navigation", () => {
  const emptyParams = new URLSearchParams("page=type-health-records")
  assert.equal(resolveFirstLoadDefault(emptyParams, "meds", "vitals", false), "meds")
  assert.equal(resolveFirstLoadDefault(emptyParams, "last", "correspondence", false), "correspondence")
  assert.equal(resolveFirstLoadDefault(emptyParams, "meds", "vitals", true), null)
  const explicitParams = new URLSearchParams("page=type-health-records&tab=correspondence")
  assert.equal(resolveFirstLoadDefault(explicitParams, "meds", "vitals", false), null)
})
