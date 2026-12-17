import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

import {
  buildAppMapTree,
  buildNonDestructiveSyncRows,
  buildScanImportUpdates,
  buildSlhRegistryCatalog,
  computeRegistrySyncPreview,
  detectSecretLikeContent,
  exportAppMapAsJson,
  exportAppMapAsMarkdown,
  formatSlhAppMapName,
} from "../lib/slh-app-map.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

test("Tree building nests sub-apps under parents and sorts cleanly", () => {
  const records = [
    { id: "p2", registry_id: "type-vehicles", parent_id: null, kind: "dashboard-card", name: "SLH-Auto", route: "/?page=type-vehicles", status: "Stable", retired: false, sort_order: 20 },
    { id: "c1", registry_id: "type-maintenance", parent_id: "p2", kind: "sub-app", name: "SLH-Auto › Maintenance Logs", route: "/?page=type-maintenance", status: "Stable", retired: false, sort_order: 22 },
    { id: "p1", registry_id: "type-health-records", parent_id: null, kind: "app", name: "SLH-Health", route: "/?page=type-health-records", status: "In progress", retired: false, sort_order: 10 },
    { id: "c2", registry_id: "type-pillbox", parent_id: "p1", kind: "sub-app", name: "SLH-Health › Pill Box", route: "/?page=type-health-records&tab=pillbox", status: "Stable", retired: false, sort_order: 11 },
  ]

  const customTree = buildAppMapTree(records, "custom")
  assert.equal(customTree.length, 2)
  assert.equal(customTree[0].record.id, "p1")
  assert.equal(customTree[0].children.length, 1)
  assert.equal(customTree[0].children[0].record.id, "c2")
  assert.equal(customTree[1].record.id, "p2")
  assert.equal(customTree[1].children[0].record.id, "c1")

  const azTree = buildAppMapTree(records, "az")
  assert.equal(azTree[0].record.name, "SLH-Auto")
  assert.equal(azTree[1].record.name, "SLH-Health")
})

test("Idempotent sync, no-overwrite of edited fields, and retired handling", () => {
  const catalog = buildSlhRegistryCatalog()
  assert.equal(formatSlhAppMapName("Auto"), "SLH-Auto")
  assert.equal(formatSlhAppMapName("Auto", "Maintenance Logs"), "SLH-Auto › Maintenance Logs")
  assert.ok(catalog.some((c) => c.name === "SLH-Auto › Registration & Docs"))
  assert.ok(catalog.some((c) => c.name === "SLH-Health › Pill Box"))

  // Existing DB records: 1 matching (with user edits + old name), 1 missing from catalog (should retire)
  const existing = [
    {
      id: "row-auto",
      registry_id: "type-vehicles",
      parent_id: null,
      kind: "dashboard-card",
      name: "SLH-Vehicles-Old",
      route: "/custom-route",
      icon: "",
      help_section: "",
      status: "Needs work",
      summary: "User custom summary",
      notes: "User custom note",
      retired: false,
      sort_order: 0,
    },
    {
      id: "row-removed",
      registry_id: "legacy-removed-module",
      parent_id: null,
      kind: "app",
      name: "SLH-Legacy",
      route: "/legacy",
      status: "Stable",
      retired: false,
      sort_order: 99,
    },
  ]

  const preview = computeRegistrySyncPreview(existing, catalog)
  assert.equal(preview.toRename.length, 1)
  assert.equal(preview.toRename[0].registry_id, "type-vehicles")
  assert.equal(preview.toRetire.length, 1)
  assert.equal(preview.toRetire[0].registry_id, "legacy-removed-module")

  const selected = new Set(["type-vehicles", "legacy-removed-module"])
  const { updates } = buildNonDestructiveSyncRows(existing, preview, selected, "synth-admin-1")

  const autoUpdate = updates.find((u) => u.id === "row-auto")
  assert.ok(autoUpdate)
  assert.equal(autoUpdate.name, "SLH-Auto")
  // Route was already set by user -> must NOT be overwritten
  assert.equal("route" in autoUpdate, false)
  // Empty fields (icon, help_section, sort_order) ARE filled
  assert.equal(autoUpdate.icon, "type-vehicles")
  assert.equal(autoUpdate.help_section, "auto")
  // User-edited summary/notes/status are NOT touched
  assert.equal("summary" in autoUpdate, false)
  assert.equal("notes" in autoUpdate, false)
  assert.equal("status" in autoUpdate, false)

  const retireUpdate = updates.find((u) => u.id === "row-removed")
  assert.ok(retireUpdate)
  assert.equal(retireUpdate.retired, true)

  // Idempotency: once all catalog items exist with current names, preview has 0 creates/renames/retires
  const syncedAll = catalog.map((c, idx) => ({
    id: `id-${idx}`,
    registry_id: c.registry_id,
    parent_id: null,
    kind: c.kind,
    name: c.name,
    route: c.route,
    status: "Stable",
    retired: false,
    sort_order: c.sort_order,
  }))
  const secondPreview = computeRegistrySyncPreview(syncedAll, catalog)
  assert.equal(secondPreview.toCreate.length, 0)
  assert.equal(secondPreview.toRename.length, 0)
  assert.equal(secondPreview.toRetire.length, 0)
  assert.equal(secondPreview.unchangedCount, catalog.length)
})

test("Scan import fills ONLY empty files/tables and secret detector warns without false-positiving on file paths", () => {
  const existing = [
    {
      id: "r1",
      registry_id: "type-pillbox",
      parent_id: null,
      kind: "sub-app",
      name: "SLH-Health › Pill Box",
      route: "",
      status: "Stable",
      files: ["custom/manual-file.ts"],
      tables: [],
      retired: false,
      sort_order: 1,
    },
  ]
  const updates = buildScanImportUpdates(existing, {
    modules: {
      "type-pillbox": {
        files: ["lib/pillbox.ts"],
        tables: ["pillbox_slots", "pillbox_settings"],
      },
    },
  })
  assert.equal(updates.length, 1)
  // Non-empty files must NOT be overwritten
  assert.equal(updates[0].files, undefined)
  // Empty tables ARE filled
  assert.deepEqual(updates[0].tables, ["pillbox_slots", "pillbox_settings"])

  // Secret detector
  assert.equal(detectSecretLikeContent("sk-test1234567890abcdef").hasWarning, true)
  assert.equal(detectSecretLikeContent("AIzaSyDummyExampleKey12345678901234").hasWarning, true)
  assert.equal(detectSecretLikeContent("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0").hasWarning, true)
  assert.equal(detectSecretLikeContent("components/app-dev-journal/SlhAppMapTab.tsx").hasWarning, false)

  // Export JSON & Markdown work cleanly
  const json = exportAppMapAsJson(existing, {})
  assert.match(json, /"schema": "slh_app_map_v1"/)
  const md = exportAppMapAsMarkdown(existing, {})
  assert.match(md, /## SLH-Health › Pill Box/)
})

test("SQL RLS review: non-admin and other users cannot read or write app_admins, slh_app_map, or slh_app_map_log", () => {
  const sql = read("supabase/migrations/20261217_slh_app_map.sql")

  // RLS enabled on all 3 tables
  assert.match(sql, /ALTER TABLE public\.app_admins ENABLE ROW LEVEL SECURITY;/i)
  assert.match(sql, /ALTER TABLE public\.slh_app_map ENABLE ROW LEVEL SECURITY;/i)
  assert.match(sql, /ALTER TABLE public\.slh_app_map_log ENABLE ROW LEVEL SECURITY;/i)

  // app_admins has NO insert/update/delete policies for authenticated users
  assert.doesNotMatch(sql, /CREATE POLICY[^\n]+ON public\.app_admins[\s\S]{0,80}FOR (INSERT|UPDATE|DELETE)/i)

  // SECURITY DEFINER function with safe search_path (unambiguous name avoids overload collision)
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_slh_app_admin\(\)/i)
  assert.match(sql, /SECURITY DEFINER/i)
  assert.match(sql, /SET search_path = public, pg_temp/i)

  // No user_metadata or email-claim authorization in executable SQL statements
  const sqlNoComments = sql.replace(/--[^\n]*/g, "")
  assert.doesNotMatch(sqlNoComments, /user_metadata|jwt\(\)->>'email'/i)

  // All 4 operations on slh_app_map and slh_app_map_log require BOTH auth.uid() = user_id AND public.is_slh_app_admin()
  const adminGuardMatches = sql.match(/auth\.uid\(\)\s*=\s*user_id\s+AND\s+public\.is_slh_app_admin\(\)/gi) || []
  assert.ok(adminGuardMatches.length >= 10, `Expected >=10 RLS admin+owner guards, found ${adminGuardMatches.length}`)
})

test("Collapsed Dev Journal ProjectCard renders compact 2-line layout with Name, Platform, AI Agent, Google Keep, and Google Account", () => {
  const card = read("components/app-dev-journal/journal/components/ProjectCard.tsx")
  assert.match(card, /data-project-card-collapsed="true"/)
  assert.match(card, /Platform:/)
  assert.match(card, /AI:/)
  assert.match(card, /Keep:/)
  assert.match(card, /Account:/)
})
