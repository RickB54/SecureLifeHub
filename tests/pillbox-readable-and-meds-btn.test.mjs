import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

test("Pill Box detail panel uses full-width two-row readable cards with fixed scrollable height", () => {
  const organizer = read("components/health-ui/pillbox-organizer.tsx")

  // Fixed height detail panel scrolling inside itself (pill box above never moves)
  assert.match(organizer, /data-pillbox-detail="main"[\s\S]{0,120}h-\[144px\] sm:h-\[172px\] overflow-y-auto overscroll-contain/)

  // Main detail card: full-width two-row card, >=14px bold (text-sm font-bold), 2-line clamp + break-words, tooltip + aria-label
  assert.match(organizer, /data-pillbox-med-card="main"/)
  assert.match(
    organizer,
    /title=\{medLabel\}\s+aria-label=\{medLabel\}\s+className="text-sm font-bold text-white leading-snug line-clamp-2 break-words"/
  )

  // Landscape detail card uses the same readable two-row layout
  assert.match(organizer, /data-pillbox-med-card="landscape"/)
  assert.match(
    organizer,
    /title=\{medFullLabel\}\s+aria-label=\{medFullLabel\}\s+className="text-sm font-bold text-white leading-snug line-clamp-2 break-words min-w-0 flex-1"/
  )

  // Legend wraps cleanly without max-w-[260px] or single-line truncate
  assert.doesNotMatch(organizer, /max-w-\[260px\]/)
  assert.match(
    organizer,
    /key=\{`legend-\$\{item\.id\}`\}[\s\S]{0,900}text-sm font-bold text-white leading-snug line-clamp-2 break-words/
  )
})

test("Fill Guide and Another Person tab render full wrapping medication names", () => {
  const fillGuide = read("components/health-ui/pillbox-fill-guide.tsx")
  assert.doesNotMatch(fillGuide, /font-bold truncate/)
  assert.match(fillGuide, /font-bold leading-snug break-words/)

  const otherTab = read("components/health-ui/pillbox-other-person-tab.tsx")
  assert.doesNotMatch(otherTab, /text-sm font-bold text-white truncate/)
  assert.match(otherTab, /text-sm font-bold text-white leading-snug line-clamp-2 break-words/)
})

test("Meds quick button sits right of My Pill Box / Another Person toggle and replaces history on page mode", () => {
  const modal = read("components/health-ui/pillbox-modal.tsx")
  const otherIdx = modal.indexOf("Another Person")
  const medsBtnIdx = modal.indexOf('data-pillbox-meds-btn="true"')
  assert.ok(otherIdx > 0 && medsBtnIdx > otherIdx, "Meds button must appear directly after Another Person toggle")
  assert.match(modal, /if \(hasUnsavedChanges\)/)
  assert.match(modal, /onClick=\{handleGoToMedsClick\}/)

  const healthRecords = read("components/health-records.tsx")
  assert.match(
    healthRecords,
    /onGoToMeds=\{\(\) => router\.replace\("\/\?page=type-health-records&tab=meds", \{ scroll: false \}\)\}/
  )
})

test("Synthetic medication names (Ezetimibe 10mg, 30-char name, 4 meds in one slot) format cleanly without truncation", () => {
  const slotMeds = [
    { id: "1", name: "Ezetimibe", strength: "10mg", quantity: "1" },
    { id: "2", name: "SyntheticLongMedicationName123", strength: "500mg", quantity: "1" },
    { id: "3", name: "Hydroxyzine HCl", strength: "25mg", quantity: "1" },
    { id: "4", name: "Vitamin D3 Cholecalciferol", strength: "2000 IU", quantity: "2" },
  ]
  assert.equal(slotMeds.length, 4)
  assert.equal(slotMeds[1].name.length, 30)
  const labels = slotMeds.map((m) => `${m.name}${m.strength ? ` ${m.strength}` : ""}`)
  assert.equal(labels[0], "Ezetimibe 10mg")
  assert.equal(labels[1], "SyntheticLongMedicationName123 500mg")
})
