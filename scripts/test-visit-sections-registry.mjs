import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

const rawTs = read("lib/visit-sections-registry.ts")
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

test("1. Every section in UNIFIED_VISIT_SECTIONS exists in BOTH VisitModeScreen and DoctorVisitHub", () => {
  const visitModeSrc = read("components/doctor-visit-hub/VisitModeScreen.tsx")
  const classicSrc = read("components/doctor-visit-hub/DoctorVisitHub.tsx")
  assert.equal(mod.UNIFIED_VISIT_SECTIONS.length, 13, "Registry must contain all 13 unified visit sections")

  for (const sec of mod.UNIFIED_VISIT_SECTIONS) {
    const idToken = `"${sec.id}"`
    assert.ok(
      visitModeSrc.includes(idToken),
      `VisitModeScreen.tsx is missing registry section: ${sec.id} (${sec.label})`
    )
    assert.ok(
      classicSrc.includes(idToken),
      `DoctorVisitHub.tsx is missing registry section: ${sec.id} (${sec.label})`
    )
  }
})

test("2. Shared VisitMedListModal wired into both hubs + Show Doctor text formatting", () => {
  const visitModeSrc = read("components/doctor-visit-hub/VisitModeScreen.tsx")
  const classicSrc = read("components/doctor-visit-hub/DoctorVisitHub.tsx")
  assert.match(visitModeSrc, /Choose meds for this visit/)
  assert.match(classicSrc, /Choose meds for this visit/)
  assert.match(visitModeSrc, /VisitMedListModal/)
  assert.match(classicSrc, /VisitMedListModal/)

  const txt = mod.formatVisitMedListPlainText({
    doctorName: "Dr Pappavaselio",
    datePrepared: "12/22/2026",
    allergies: "Penicillin",
    meds: [
      {
        medId: "m1",
        included: true,
        takingNow: true,
        howTakenNow: "1/2 tablet at night",
        name: "Zolpidem",
        strength: "5mg",
        prescriber: "Dr Kirk",
        startDate: "2026-01-10",
        lastTaken: "2026-12-21",
      },
    ],
    customItems: [
      { id: "c1", name: "Systane Eye Drops", dose: "1 drop", howUsed: "twice daily", reason: "dry eyes", takingNow: true },
    ],
    interactionNotes: ["Zolpidem + Hydroxyzine"],
  })
  assert.match(txt, /Dr Pappavaselio/)
  assert.match(txt, /Penicillin/)
  assert.match(txt, /1\/2 tablet at night/)
  assert.match(txt, /Systane Eye Drops/)
  assert.match(txt, /Possible interaction noted on the label\. For clinician review\./)
})

test("3. Scope filtering (This visit / This doctor / Everything) & per-device section reorder", () => {
  const ctx = { visitId: "apt-1", doctorId: "doc-1", doctorName: "Dr Pappavaselio" }
  const linkedToVisit = { visit_id: "apt-1", doctor_id: "doc-1", status: "closed" }
  const openForDoctor = { visit_id: null, doctor_id: "doc-1", status: "open" }
  const otherDoctor = { visit_id: "apt-2", doctor_id: "doc-2", doctor_name: "Dr Other", status: "open" }

  assert.equal(mod.matchesVisitScope(linkedToVisit, "this_visit", ctx), true)
  assert.equal(mod.matchesVisitScope(openForDoctor, "this_visit", ctx), true)
  assert.equal(mod.matchesVisitScope(otherDoctor, "this_visit", ctx), false)
  assert.equal(mod.matchesVisitScope(otherDoctor, "this_doctor", ctx), false)
  assert.equal(mod.matchesVisitScope(otherDoctor, "everything", ctx), true)

  const reordered = mod.reorderVisitSection(["nextAppt", "questions", "meds"], "meds", "up")
  assert.deepEqual(reordered, ["nextAppt", "meds", "questions"])
})

console.log(`\nAll ${passed} visit sections & med list tests passed.`)
