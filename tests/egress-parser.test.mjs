import test from "node:test"
import assert from "node:assert/strict"

import { parseSupabaseUsageText } from "../lib/egress-parser.ts"

test("parseSupabaseUsageText parses markdown-formatted Supabase Free plan usage block", () => {
  const sample = `
Projects
Free plan usage
Current billing cycle
[Egress](https://supabase.com/dashboard/org/exampleorg123/usage#egress)
[0.01 / 5 GB](https://supabase.com/dashboard/org/exampleorg123/usage#egress)
[Database size](https://supabase.com/dashboard/org/exampleorg123/usage#databaseSize)
[44 / 500 MB](https://supabase.com/dashboard/org/exampleorg123/usage#databaseSize)
[Monthly active users](https://supabase.com/dashboard/org/exampleorg123/usage#mau)
[0 / 50,000](https://supabase.com/dashboard/org/exampleorg123/usage#mau)
[File storage](https://supabase.com/dashboard/org/exampleorg123/usage#storageSize)
[0.00 / 1 GB](https://supabase.com/dashboard/org/exampleorg123/usage#storageSize)
[Log Ingestion](https://supabase.com/dashboard/org/exampleorg123/usage#logIngestion)
[0.00 / 1 GB](https://supabase.com/dashboard/org/exampleorg123/usage#logIngestion)
[Log Query](https://supabase.com/dashboard/org/exampleorg123/usage#logQuery)
[0 / 100 GB](https://supabase.com/dashboard/org/exampleorg123/usage#logQuery)
`
  const res = parseSupabaseUsageText(sample)
  assert.ok(res, "should parse sample usage block")
  assert.equal(res.egress?.used, 0.01)
  assert.equal(res.egress?.limit, 5)
  assert.equal(res.egress?.unit, "GB")
  assert.equal(res.databaseSize?.used, 44)
  assert.equal(res.databaseSize?.limit, 500)
  assert.equal(res.databaseSize?.unit, "MB")
  assert.equal(res.mau?.used, 0)
  assert.equal(res.mau?.limit, 50000)
  assert.equal(res.fileStorage?.used, 0)
  assert.equal(res.fileStorage?.limit, 1)
  assert.equal(res.logIngestion?.used, 0)
  assert.equal(res.logIngestion?.limit, 1)
  assert.equal(res.logQuery?.used, 0)
  assert.equal(res.logQuery?.limit, 100)
  assert.equal(res.detectedUsageUrl, "https://supabase.com/dashboard/org/exampleorg123/usage#egress")
})

test("parseSupabaseUsageText parses plain copied text without links", () => {
  const plain = `
Egress
1.25 / 5 GB
Database size
120 / 500 MB
Monthly active users
12 / 50,000
File storage
0.15 / 1 GB
Log Ingestion
0.05 / 1 GB
Log Query
2 / 100 GB
`
  const res = parseSupabaseUsageText(plain)
  assert.ok(res)
  assert.equal(res.egress?.used, 1.25)
  assert.equal(res.databaseSize?.used, 120)
  assert.equal(res.mau?.used, 12)
  assert.equal(res.fileStorage?.used, 0.15)
  assert.equal(res.logIngestion?.used, 0.05)
  assert.equal(res.logQuery?.used, 2)
})
