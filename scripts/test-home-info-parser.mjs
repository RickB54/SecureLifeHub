import assert from "node:assert/strict"
import {
  parseHomeInfoText,
  validateHomeInfoImportFile,
  validateHomeInfoPasteSize,
  buildWifiQrPayload,
  HOME_INFO_SECTION_HELP,
} from "../lib/home-info-parser.ts"

// 1. Appliance with model, serial, purchase date & "2 year warranty"
const appRes = parseHomeInfoText(
  "appliances",
  `Test Fridge
Brand: SampleBrand
Model: RF-1000
Serial: SN-9999
Purchase Date: 2024-06-15
2 year warranty
Extra mystery line`
)
assert.equal(appRes.records.length, 1)
assert.equal(appRes.records[0].fields.brand, "SampleBrand")
assert.equal(appRes.records[0].fields.model, "RF-1000")
assert.equal(appRes.records[0].fields.serial, "SN-9999")
assert.equal(appRes.records[0].fields.warrantyEnd, "2026-06-15")
assert.ok(appRes.records[0].fields.notes.includes("Extra mystery line"), "unknown line lands in Notes")
console.log("PASS 1: Appliance parsing + warranty calc + unknown line -> Notes")

// 2. Wi-Fi separates password into secretPassword, never in notes or sourceLines
const wifiRes = parseHomeInfoText("wifi", "SSID: DemoNet\nPassword: SyntheticSecret!1\nSecurity: WPA2")
assert.equal(wifiRes.records.length, 1)
assert.equal(wifiRes.records[0].fields.ssid, "DemoNet")
assert.equal(wifiRes.records[0].secretPassword, "SyntheticSecret!1")
assert.ok(!wifiRes.records[0].fields.notes.includes("SyntheticSecret!1"))
assert.ok(!JSON.stringify(wifiRes.records[0].sourceLines).includes("SyntheticSecret!1"))
assert.ok(buildWifiQrPayload("DemoNet", "SyntheticSecret!1", "WPA2").startsWith("WIFI:T:WPA;S:DemoNet;"))
console.log("PASS 2: Wi-Fi secret separated + on-device QR payload")

// 3. Breaker lines in two formats
const brkRes = parseHomeInfoText("breaker", "1 - 20A - Kitchen outlets\nBreaker 5, 15 amp, Bedroom")
assert.equal(brkRes.records.length, 2)
assert.equal(brkRes.records[0].fields.number, "1")
assert.equal(brkRes.records[0].fields.amps, "20")
assert.equal(brkRes.records[1].fields.number, "5")
assert.equal(brkRes.records[1].fields.amps, "15")
console.log("PASS 3: Breaker panel two-format parsing")

// 4. Contact block with phone & email
const cntRes = parseHomeInfoText("contacts", "Demo Plumbing\nTrade: Plumber\n(555) 234-5678\ninfo@demo.example")
assert.equal(cntRes.records.length, 1)
assert.equal(cntRes.records[0].fields.phone, "(555) 234-5678")
assert.equal(cntRes.records[0].fields.email, "info@demo.example")
console.log("PASS 4: Contact block parsing")

// 5. File type rejection
assert.equal(validateHomeInfoImportFile("notes.txt", 1024).ok, true)
assert.equal(validateHomeInfoImportFile("scan.pdf", 1024).ok, false)
assert.equal(validateHomeInfoImportFile("photo.jpg", 1024).ok, false)
console.log("PASS 5: .txt accepted, .pdf/.jpg rejected")

// 6. 25 KB paste blocked
const bigText = "a".repeat(25 * 1024)
assert.equal(validateHomeInfoPasteSize(bigText).ok, false)
assert.ok(parseHomeInfoText("appliances", bigText).error)
console.log("PASS 6: 25 KB paste blocked")

// 7. All 6 sections have Help guides
for (const sec of ["appliances", "wifi", "breaker", "paint", "contacts", "manuals"]) {
  assert.ok(HOME_INFO_SECTION_HELP[sec]?.example, `Missing help guide for ${sec}`)
}
console.log("PASS 7: All 6 section Help guides present")

console.log("\nALL HOME INFO PARSER TESTS PASSED.")
