#!/usr/bin/env node
// Scans SecureLifeHub source files and SQL migrations for file paths and database table names per module.
// NEVER reads .env files, values, environment variables, keys, or personal data.
// Writes gitignored .slh-app-map-scan.json for admin "Import scan" in SLH App Map.

import fs from "node:fs"
import path from "node:path"

const root = process.cwd()
const outPath = path.join(root, ".slh-app-map-scan.json")

const MODULE_RULES = [
  { registry_id: "passwords", keywords: ["password", "vault", "reused-password", "security-audit"] },
  { registry_id: "financial-cards", keywords: ["financial-card", "payment-card"] },
  { registry_id: "type-budget", keywords: ["budget", "bills", "asset"] },
  { registry_id: "type-health-records", keywords: ["health-records", "health-store", "health-ui", "health-labels"] },
  { registry_id: "type-medications", keywords: ["medication", "med-dose", "meds-due", "pill-count", "med-interaction"] },
  { registry_id: "type-pillbox", keywords: ["pillbox"] },
  { registry_id: "type-vitals", keywords: ["vital"] },
  { registry_id: "type-lab-results", keywords: ["lab-result"] },
  { registry_id: "type-health-issues", keywords: ["health-issue"] },
  { registry_id: "type-condition-explorer", keywords: ["condition-explorer", "hpo"] },
  { registry_id: "type-doctor-visit-hub", keywords: ["doctor-visit-hub", "visit-hub"] },
  { registry_id: "type-health-ai", keywords: ["medication-ai", "medication-qa", "dr-ai"] },
  { registry_id: "calendar", keywords: ["calendar"] },
  { registry_id: "type-social-security", keywords: ["social-security"] },
  { registry_id: "secure-database", keywords: ["secure-database"] },
  { registry_id: "type-app-dev-journal", keywords: ["app-dev-journal", "journal"] },
  { registry_id: "type-ag-tracker", keywords: ["ag-tracker", "agaccounttracker", "ag_account"] },
  { registry_id: "type-gdft", keywords: ["gdft", "gym"] },
  { registry_id: "type-sticky-notes", keywords: ["sticky-note", "notes"] },
  { registry_id: "type-goals", keywords: ["goal", "habit"] },
  { registry_id: "type-business", keywords: ["business", "client"] },
  { registry_id: "type-subscriptions", keywords: ["subscription"] },
  { registry_id: "type-vehicles", keywords: ["vehicle", "maintenance"] },
  { registry_id: "type-travel", keywords: ["travel"] },
  { registry_id: "type-digital-life", keywords: ["digital-life", "social"] },
  { registry_id: "type-diary", keywords: ["diary"] },
  { registry_id: "type-media", keywords: ["media"] },
  { registry_id: "contacts", keywords: ["contact"] },
  { registry_id: "todo", keywords: ["todo"] },
]

function walkDir(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const ent of entries) {
    if (ent.name.startsWith(".") || ent.name === "node_modules" || ent.name === "backup") continue
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) {
      walkDir(full, acc)
    } else if (/\.(ts|tsx|js|mjs|sql)$/.test(ent.name)) {
      acc.push(full)
    }
  }
  return acc
}

function extractTableNames(content) {
  const tables = new Set()
  const fromRe = /\.from\(\s*["'`]([a-zA-Z0-9_]+)["'`]\s*\)/g
  let m
  while ((m = fromRe.exec(content))) {
    tables.add(m[1])
  }
  const sqlRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z0-9_]+)/gi
  while ((m = sqlRe.exec(content))) {
    tables.add(m[1])
  }
  return Array.from(tables)
}

const allFiles = [
  ...walkDir(path.join(root, "components")),
  ...walkDir(path.join(root, "lib")),
  ...walkDir(path.join(root, "app")),
  ...walkDir(path.join(root, "supabase", "migrations")),
]

const modules = {}

for (const abs of allFiles) {
  const rel = path.relative(root, abs).replace(/\\/g, "/")
  const lowerRel = rel.toLowerCase()
  const matched = MODULE_RULES.filter((rule) =>
    rule.keywords.some((kw) => lowerRel.includes(kw))
  )
  if (matched.length === 0) continue

  let tables = []
  try {
    const content = fs.readFileSync(abs, "utf8")
    tables = extractTableNames(content)
  } catch {
    tables = []
  }

  for (const rule of matched) {
    if (!modules[rule.registry_id]) {
      modules[rule.registry_id] = { files: new Set(), tables: new Set() }
    }
    modules[rule.registry_id].files.add(rel)
    for (const t of tables) modules[rule.registry_id].tables.add(t)
  }
}

const serializable = {
  generatedAt: new Date().toISOString(),
  modules: Object.fromEntries(
    Object.entries(modules).map(([id, val]) => [
      id,
      {
        files: Array.from(val.files).sort().slice(0, 30),
        tables: Array.from(val.tables).sort(),
      },
    ])
  ),
}

fs.writeFileSync(outPath, JSON.stringify(serializable, null, 2), "utf8")
console.log(`SLH App Map scan written to .slh-app-map-scan.json (${Object.keys(serializable.modules).length} modules)`)
