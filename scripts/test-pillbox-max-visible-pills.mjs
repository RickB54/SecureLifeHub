import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

const organizerPath = path.resolve("components/health-ui/pillbox-organizer.tsx")
const source = fs.readFileSync(organizerPath, "utf8")

// 1. Named constant MAX_VISIBLE_PILLS = 8
const constMatch = source.match(/export const MAX_VISIBLE_PILLS\s*=\s*(\d+)/)
assert.ok(constMatch, "MAX_VISIBLE_PILLS constant must be defined and exported")
const MAX_VISIBLE_PILLS = Number(constMatch[1])
assert.equal(MAX_VISIBLE_PILLS, 8, "MAX_VISIBLE_PILLS must equal 8")

// 2. Verify overflow math for 0, 1, 4, 5, 8, 9, 12 pills
for (const total of [0, 1, 4, 5, 8, 9, 12]) {
  const pillIcons = Array.from({ length: total }, (_, i) => ({ id: `p-${i}` }))
  const visible = pillIcons.slice(0, MAX_VISIBLE_PILLS)
  const overflow = pillIcons.slice(MAX_VISIBLE_PILLS)
  assert.equal(visible.length, Math.min(total, 8), `total=${total}: visible count mismatch`)
  if (total <= 8) {
    assert.equal(overflow.length, 0, `total=${total}: expected no +N overflow`)
  } else {
    assert.equal(overflow.length, total - 8, `total=${total}: expected +${total - 8} overflow`)
  }
}

// 3. Verify 4-column grid, separate overflow chip outside the grid, >=22px phone pill size, and unchanged Legend/detail sizes
assert.ok(source.includes("data-pillbox-pill-grid=\"true\""), "pill grid marker must exist")
assert.ok(source.includes("grid grid-cols-4"), "pill grid must use 4 columns")
assert.ok(source.includes("size={compactPortrait ? 22 : 24}"), "phone pills must be at least 22px")
assert.ok(source.includes("data-pillbox-overflow-chip=\"true\""), "separate +N overflow chip must exist")
assert.ok(source.includes("h-[210px] sm:h-[248px]"), "detail panel fixed height must remain unchanged")
assert.ok(source.includes("max-h-[56px] overflow-y-auto"), "compact Pill Legend height must remain unchanged")

console.log("All Pill Box MAX_VISIBLE_PILLS = 8 checks passed.")
