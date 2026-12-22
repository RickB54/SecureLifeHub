import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

const root = process.cwd()
const rawTs = fs.readFileSync(path.join(root, "lib/lab-paste-importer.ts"), "utf8")
const transpiled = ts.transpileModule(rawTs, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = await import(`data:text/javascript;base64,${Buffer.from(transpiled).toString("base64")}`)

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

test("1. Quest synthetic fixture: Lipid Panel with missing LDL/ratio/non-HDL ranges, > OR = 40, synonyms, never Normal without lab range", () => {
  const questText = `
QUEST DIAGNOSTICS
Patient Name: Jane Synthetic
DOB: 01/02/1975
NPI: 1234567890
Specimen ID: QST-999111
Date Collected: 12/03/2026 08:15 AM
Ordering Physician: Sarah Miller, M.D.
Fasting: Yes
Page 1 of 2

LIPID PANEL WITH REFLEX TO DIRECT LDL
CHOLESTEROL, TOTAL  192  mg/dL  <200
HDL CHOLESTEROL  48  mg/dL  > OR = 40
TRIGLYCERIDES  140  mg/dL  <150
LDL-CHOLESTEROL  116  mg/dL
CHOL/HDLC RATIO  4.0
NON HDL CHOLESTEROL  144  mg/dL
`
  const out = mod.parseLabPasteReport(questText, [], undefined, { todayIso: "2026-12-21" })
  assert.equal(out.header.labName, "Quest Diagnostics")
  assert.equal(out.header.dateCollected, "2026-12-03")
  assert.equal(out.header.dateSource, "Collected")
  assert.equal(out.header.orderingPhysician, "Sarah Miller")
  assert.equal(out.header.fasting, true)

  // Verify meta lines are NOT in results
  assert.ok(!out.results.some((r) => /jane|npi|specimen|page/i.test(r.test_name)))

  // Verify > OR = 40 parsed cleanly
  const hdl = out.results.find((r) => r.normalized_test_key === "hdl")
  assert.equal(hdl.reference_low, 40)
  assert.equal(hdl.flag_status, "normal")

  // Verify missing ranges use sourced Typical range and are NEVER marked "normal"
  const ldl = out.results.find((r) => r.normalized_test_key === "ldl")
  assert.equal(ldl.test_name, "LDL Cholesterol")
  assert.match(ldl.reference_text, /Typical range \(not from your lab\)/)
  assert.notEqual(ldl.flag_status, "normal")

  const ratio = out.results.find((r) => r.normalized_test_key === "chol_hdl_ratio")
  assert.equal(ratio.test_name, "Chol/HDL Ratio")
  assert.notEqual(ratio.flag_status, "normal")

  const nonHdl = out.results.find((r) => r.normalized_test_key === "non_hdl")
  assert.equal(nonHdl.test_name, "Non-HDL Cholesterol")
  assert.notEqual(nonHdl.flag_status, "normal")
})

test("2. A1c panel with eAG -> calculated A1c (5.9%) + header measurements sent to Vitals (never lab tests)", () => {
  const text = `
Quest Diagnostics
Date of Service: 11/15/2026
Ordered by: Dr. Alex Rivera, DO
FASTING
WAIST CIRCUMFERENCE (IN) 43
HEIGHT (FT) 5
HEIGHT (IN) 11
WEIGHT (LBS) 222
BP, SYSTOLIC (mmHg) 158
BP, DIASTOLIC (mmHg) 83

HEMOGLOBIN A1c
eAG 123 mg/dL <117 H
Glucose 104 mg/dL 70-99 H
Sodium 140 mmol/L 135-146
`
  const out = mod.parseLabPasteReport(text, [], undefined, { todayIso: "2026-12-21" })
  // Measurements combined into Vitals, zero in lab results
  assert.equal(out.extractedVitals.length, 4, "Should combine into 4 vitals: weight, waist, height, BP")
  const height = out.extractedVitals.find((v) => v.kind === "height")
  const bp = out.extractedVitals.find((v) => v.kind === "blood_pressure")
  assert.equal(height.value, "5 ft 11 in")
  assert.equal(bp.value, "158/83")
  assert.ok(!out.results.some((r) => /waist|height|weight|systolic|diastolic/i.test(r.test_name)))

  // Calculated A1c from eAG 123 -> (123+46.7)/28.7 = 5.9%
  assert.equal(out.derivedA1cAdded, true)
  const calcA1c = out.results.find((r) => r.normalized_test_key === "hba1c")
  assert.equal(calcA1c.test_name, "Hemoglobin A1c (calculated from eAG)")
  assert.equal(calcA1c.value_numeric, 5.9)
  assert.equal(calcA1c.is_calculated, true)

  // Printed A1c must NOT be overwritten
  const withPrintedA1c = text + "\nHEMOGLOBIN A1c 6.2 % <5.7 H\n"
  const out2 = mod.parseLabPasteReport(withPrintedA1c, [], undefined, { todayIso: "2026-12-21" })
  assert.equal(out2.derivedA1cAdded, false)
  const printedA1c = out2.results.find((r) => r.normalized_test_key === "hba1c")
  assert.equal(printedA1c.value_numeric, 6.2)
})

test("3. LabCorp clean CMP report: all checks pass -> auto-save eligible, synonyms & credentials stripped", () => {
  const labcorpText = `
LabCorp
Date Collected: 2026-11-20
Provider: Jordan Lee, PA-C
Fasting: Y

COMPREHENSIVE METABOLIC PANEL
Sodium 139 mmol/L 135-146
Potassium 4.2 mmol/L 3.5-5.3
Chloride 102 mmol/L 98-110
Creatinine 0.95 mg/dL 0.76-1.27
ALT (SGPT) 24 U/L 9-46
AST (SGOT) 21 U/L 10-40
eGFR If NonAfricn Am 88 mL/min/1.73m2 >=60
`
  const out = mod.parseLabPasteReport(labcorpText, [], undefined, { todayIso: "2026-12-21" })
  assert.equal(out.header.labName, "LabCorp")
  assert.equal(out.header.orderingPhysician, "Jordan Lee")
  assert.equal(out.header.fasting, true)
  assert.equal(out.results.length, 7)
  assert.equal(out.checks.allPassed, true, `Expected all checks to pass, got: ${out.checks.reasons.join("; ")}`)
})

test("4. Portal report: assumed date from Received (blocks silent auto-save), qualitative urinalysis, future/pre-1990 dates rejected, flag conflict, learned aliases, identifier stripping", () => {
  const portalText = `
MyChart
Received: Nov 10, 2026
URINALYSIS
Color Yellow Yellow
Appearance Clear Clear
Protein Trace Negative
Glucose 140 mg/dL 70-99 L
Custom Marker XYZ 12.5 U/L 5-20
`
  const userAliases = [
    { alias_name: "custom marker xyz", normalized_test_key: "custom_xyz", display_name: "My Custom XYZ" },
  ]
  const out = mod.parseLabPasteReport(portalText, userAliases, undefined, { todayIso: "2026-12-21" })
  assert.equal(out.header.labName, "MyChart Portal")
  assert.equal(out.header.dateCollected, "2026-11-10")
  assert.equal(out.header.dateAssumedFrom, "Received")
  assert.equal(out.checks.allPassed, false, "Assumed date + flag conflict must NOT auto-save silently")

  const traceRow = out.results.find((r) => r.test_name === "Protein")
  assert.equal(traceRow.value_text, "Trace")
  assert.equal(traceRow.flag_status, "high")

  // Flag conflict: Glucose 140 vs 70-99 printed as L -> keeps printed L + marks flag_conflict
  const glu = out.results.find((r) => r.normalized_test_key === "glucose")
  assert.equal(glu.flag_status, "low")
  assert.equal(glu.flag_conflict, true)

  // User learned alias applied
  const custom = out.results.find((r) => r.normalized_test_key === "custom_xyz")
  assert.equal(custom.test_name, "My Custom XYZ")

  // Future date & pre-1990 date rejected (never silently replaced with today!)
  const futureOut = mod.parseLabPasteReport("Collected: 2029-05-01\nSodium 140 mmol/L 135-146", [], undefined, {
    todayIso: "2026-12-21",
  })
  assert.equal(futureOut.header.dateCollected, null)
  assert.match(futureOut.header.dateRejectedReason, /Future date rejected/)

  const oldOut = mod.parseLabPasteReport("Collected: 1985-05-01\nSodium 140 mmol/L 135-146", [], undefined, {
    todayIso: "2026-12-21",
  })
  assert.equal(oldOut.header.dateCollected, null)
  assert.match(oldOut.header.dateRejectedReason, /before 1990/)

  // Identifier stripping for optional AI fallback
  const stripped = mod.stripPatientIdentifiers([
    "Patient Name: John Doe",
    "DOB: 04/12/1970",
    "Phone: 555-123-4567",
    "Vitamin D 25-OH 34 ng/mL 30-100",
  ])
  assert.deepEqual(stripped, ["Vitamin D 25-OH 34 ng/mL 30-100"])
})

console.log(`\nAll ${passed} lab paste importer tests passed.`)
