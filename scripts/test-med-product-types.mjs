import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.cwd()

const prodMod = await import(
  pathToFileURL(path.join(root, "lib", "med-product-types.ts")).href
)
const countMod = await import(
  pathToFileURL(path.join(root, "lib", "pill-count.ts")).href
)

const {
  PRODUCT_TYPE_OPTIONS,
  PRODUCT_DRAWING_GROUPS,
  mapLegacyProductType,
  getDefaultDrawingForProductType,
  getDefaultRouteForProductType,
  isOralProductMed,
  formatMedProductSummaryLine,
  getExpiryStatusBadges,
} = prodMod

const { calculatePillCountEstimate } = countMod

let passed = 0
function test(name, fn) {
  fn()
  console.log(`PASS: ${name}`)
  passed += 1
}

test("1. Every product type maps to a valid grouped drawing and PillSvg supports 20/32/64px sizes", () => {
  assert.ok(PRODUCT_TYPE_OPTIONS.length >= 29)
  const pillSvgSrc = fs.readFileSync(
    path.join(root, "components", "health-ui", "pill-svg.tsx"),
    "utf8"
  )
  const pillboxSrc = fs.readFileSync(
    path.join(root, "lib", "pillbox.ts"),
    "utf8"
  )
  const allShapes = PRODUCT_DRAWING_GROUPS.flatMap((g) => g.shapes.map((s) => s.id))
  for (const pt of PRODUCT_TYPE_OPTIONS) {
    const drawing = getDefaultDrawingForProductType(pt.value)
    assert.ok(allShapes.includes(drawing), `Drawing "${drawing}" for ${pt.value} must exist in grouped picker`)
    assert.ok(pillboxSrc.includes(`"${drawing}"`), `normalizePillShapeId must include "${drawing}"`)
  }
  for (const requiredShape of [
    "jar",
    "tube",
    "tin",
    "pump-bottle",
    "spray-bottle",
    "nasal-spray",
    "dropper-bottle",
    "liquid-bottle",
    "foam-can",
    "inhaler",
    "patch",
    "pen-injector",
    "syringe",
    "suppository",
    "powder-packet",
  ]) {
    assert.ok(pillSvgSrc.includes(`case "${requiredShape}"`), `PillSvg missing case "${requiredShape}"`)
  }
  assert.ok(pillSvgSrc.includes("width={size}") && pillSvgSrc.includes("height={size}"))
})

test("2. Legacy Form values and old pill shapes load and map cleanly", () => {
  assert.equal(mapLegacyProductType("Cream/Ointment"), "Cream")
  assert.equal(mapLegacyProductType("Liquid"), "Liquid")
  assert.equal(mapLegacyProductType("Inhaler"), "Inhaler")
  assert.equal(getDefaultRouteForProductType("Cream"), "On the skin")
  assert.equal(getDefaultRouteForProductType("Drops (eye)"), "In the eye")

  const pillboxSrc = fs.readFileSync(path.join(root, "lib", "pillbox.ts"), "utf8")
  assert.ok(pillboxSrc.includes('case "oblong"') || pillboxSrc.includes('"oblong"'))
  assert.ok(pillboxSrc.includes('"round"') && pillboxSrc.includes('"capsule"'))
})

test("3. Card summary line, expiry badges, and export fields work for topical products", () => {
  const synthCream = {
    id: "cream-1",
    title: "Hydrocortisone",
    item_metadata: {
      dosage: "1%",
      dosageForm: "Cream",
      route: "On the skin",
      whereApplied: ["Eyelids"],
      amountPerUse: "thin layer",
      frequency: "twice daily",
      expiryDate: "2020-01-01",
    },
  }
  assert.equal(
    formatMedProductSummaryLine(synthCream),
    "Cream 1% - On the skin - Eyelids - thin layer twice daily"
  )
  const badges = getExpiryStatusBadges(synthCream.item_metadata, "2026-12-23")
  assert.equal(badges.length, 1)
  assert.equal(badges[0].tone, "danger")

  const exportSrc = fs.readFileSync(
    path.join(root, "lib", "medication-export.ts"),
    "utf8"
  )
  assert.ok(exportSrc.includes("Product type"))
  assert.ok(exportSrc.includes("Where applied"))
  assert.ok(exportSrc.includes("Amount per use"))
})

test("4. Pill Box skips non-oral items while oral pill count math stays unchanged", () => {
  const oralMed = {
    id: "oral-1",
    title: "Morning Tablet",
    item_metadata: {
      dosage: "10mg",
      dosageForm: "Tablet",
      route: "By mouth",
      frequency: "Once Daily - Morning",
      reminders: ["09:00"],
      pillsPerDose: 1,
    },
  }
  const topicalMed = {
    id: "topical-1",
    title: "Skin Cream",
    item_metadata: {
      dosage: "1%",
      dosageForm: "Cream",
      route: "On the skin",
      frequency: "Once Daily - Morning",
      reminders: ["09:00"],
    },
  }
  const inhalerMed = {
    id: "inh-1",
    title: "Rescue Inhaler",
    item_metadata: { dosageForm: "Inhaler", route: "Inhaled" },
  }
  assert.equal(isOralProductMed(oralMed), true)
  assert.equal(isOralProductMed(topicalMed), false)
  assert.equal(isOralProductMed(inhalerMed), false)

  const pillboxSrc = fs.readFileSync(path.join(root, "lib", "pillbox.ts"), "utf8")
  assert.ok(pillboxSrc.includes("!isOralProductMed(med)"))
  assert.ok(pillboxSrc.includes("Not placed: not an oral product"))

  // Oral pill count math unchanged
  const est = calculatePillCountEstimate({
    trackInventory: true,
    totalQuantity: 30,
    quantity: 30,
    pillsPerDose: 1,
    frequency: "Once Daily",
    countMethod: "logged",
    takenLog: [],
    skippedLog: [],
  })
  assert.equal(est?.remaining, 30)
})

console.log(`\nAll ${passed} medication product type & drawing tests passed.`)
