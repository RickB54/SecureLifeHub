import assert from "node:assert/strict"
import {
  buildHaWsUrl,
  isHttpBlockedFromHttps,
  isConfirmationRequiredDomain,
  buildServiceCallMessage,
  computeHaSummary,
  buildCorsSnippet,
} from "../lib/home-assistant.ts"

// 1. Mixed-content http blocked from https
assert.equal(isHttpBlockedFromHttps("http://192.168.1.10:8123", "https:"), true)
assert.equal(isHttpBlockedFromHttps("https://demo.ui.nabu.casa", "https:"), false)
assert.equal(buildHaWsUrl("https://demo.ui.nabu.casa/"), "wss://demo.ui.nabu.casa/api/websocket")
console.log("PASS 1: URL normalization, WSS conversion, mixed-content check")

// 2. Service call messages
const lightMsg = buildServiceCallMessage(1, "light", "turn_on", "light.kitchen", { brightness: 180 })
assert.equal(lightMsg.type, "call_service")
assert.equal(lightMsg.domain, "light")
assert.equal(lightMsg.service_data.brightness, 180)
console.log("PASS 2: Service call message builder")

// 3. Safety confirmation required for lock & garage cover, not light
assert.equal(isConfirmationRequiredDomain({ entity_id: "lock.front_door", state: "locked", attributes: {} }), true)
assert.equal(
  isConfirmationRequiredDomain({ entity_id: "cover.garage_door", state: "closed", attributes: { device_class: "garage" } }),
  true
)
assert.equal(isConfirmationRequiredDomain({ entity_id: "light.kitchen", state: "on", attributes: {} }), false)
console.log("PASS 3: Safety confirmation rules for locks & garage")

// 4. Summary calculation
const summary = computeHaSummary([
  { entity_id: "light.a", state: "on", attributes: {} },
  { entity_id: "light.b", state: "off", attributes: {} },
  { entity_id: "light.c", state: "unavailable", attributes: {} },
  { entity_id: "binary_sensor.front_door", state: "on", attributes: { device_class: "door" } },
  { entity_id: "lock.front", state: "unlocked", attributes: {} },
  { entity_id: "sensor.living_temp", state: "71", attributes: { device_class: "temperature", unit_of_measurement: "°F" } },
  { entity_id: "sensor.energy_today", state: "12.4", attributes: { device_class: "energy", unit_of_measurement: "kWh" } },
])
assert.equal(summary.lightsOn, 1)
assert.equal(summary.doorsOpen, 1)
assert.equal(summary.locksUnlocked, 1)
assert.equal(summary.temperature, "71°F")
assert.equal(summary.energyToday, "12.4 kWh")
console.log("PASS 4: Summary row calculations")

// 5. CORS snippet includes origin
assert.ok(buildCorsSnippet("https://slh.example").includes("https://slh.example"))
console.log("PASS 5: CORS configuration snippet")

console.log("\nALL HOME ASSISTANT UNIT TESTS PASSED.")
