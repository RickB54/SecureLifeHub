import assert from "node:assert/strict"
import {
  INSIGHTS_REGISTRY,
  STARTER_PRESETS,
  stripSecretKeys,
  exportInsightsLayoutJson,
  importInsightsLayoutJson,
  getDefaultInsightsPrefs,
  formatAsOfRelative,
} from "../lib/insights-registry.ts"

// 1. Every app in INSIGHTS_REGISTRY has >= 3 metrics
assert.ok(INSIGHTS_REGISTRY.length >= 25, `Expected >=25 apps, got ${INSIGHTS_REGISTRY.length}`)
for (const app of INSIGHTS_REGISTRY) {
  assert.ok(app.metrics.length >= 3, `App "${app.id}" must have >=3 metrics, has ${app.metrics.length}`)
}
console.log(`PASS 1: All ${INSIGHTS_REGISTRY.length} registry apps have >=3 metrics`)

// 2. Secret keys are stripped cleanly
const cleaned = stripSecretKeys({ count: 5, password: "nope", wifiKey: "nope", cardNumber: "4111", nested: { token: "abc", ok: 1 } })
assert.equal(cleaned.count, 5)
assert.equal(cleaned.password, undefined)
assert.equal(cleaned.wifiKey, undefined)
assert.equal(cleaned.cardNumber, undefined)
assert.equal(cleaned.nested.token, undefined)
assert.equal(cleaned.nested.ok, 1)
console.log("PASS 2: Secret stripping blocks passwords/tokens/card numbers")

// 3. Export / import layout round-trip (layout only, no data)
const preset = STARTER_PRESETS[0]
const exported = exportInsightsLayoutJson(preset.widgets)
const imported = importInsightsLayoutJson(exported)
assert.ok(Array.isArray(imported))
assert.equal(imported.length, preset.widgets.length)
assert.equal(imported[0].id, preset.widgets[0].id)
assert.equal(importInsightsLayoutJson("{bad"), null)
console.log("PASS 3: Layout JSON export/import round-trip works")

// 4. Default secret-class apps default to "counts" privacy
const prefs = getDefaultInsightsPrefs()
assert.equal(prefs.privacyByApp.vault, "counts")
console.log("PASS 4: Vault defaults to counts-only privacy")

// 5. Relative "as of" formatting
assert.equal(formatAsOfRelative(undefined), "no snapshot")
assert.equal(formatAsOfRelative(new Date().toISOString()), "just now")
console.log("PASS 5: Relative asOf formatting")

console.log("\nALL INSIGHTS REGISTRY TESTS PASSED.")
