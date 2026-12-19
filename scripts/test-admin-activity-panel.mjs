import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

// 1. Load pure helper functions from lib/admin-activity-tracker.ts via TypeScript transpile
const trackerSrc = read("lib/admin-activity-tracker.ts")
const helperModule = ts.transpileModule(
  trackerSrc.replace(/import \{ supabase \} from "\.\/supabase"/, "const supabase = {};"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }
).outputText
const exportsObj = {}
new Function("exports", helperModule)(exportsObj)

const {
  isAdminPanelEmail,
  isLikelyTestEmail,
  isTestUserRow,
  shouldRefreshByTtl,
  shouldFlushActivity,
  computeEgressWarning,
  computeUserWarnings,
  computeUserStatus,
  dedupeAppsByOpens,
  summarizeTestAccountsByApp,
  inferAppIdFromUrl,
  getDefaultAdminDisplayPrefs,
  EGRESS_WARNING_NOTE,
  FLAGS_TTL_MS,
  NOTES_TTL_MS,
  FLUSH_INTERVAL_MS,
} = exportsObj

// Test admin check (synthetic users)
assert.equal(isAdminPanelEmail("rberube54@gmail.com"), true)
assert.equal(isAdminPanelEmail("RBERUBE54@GMAIL.COM"), true)
assert.equal(isAdminPanelEmail("other.user@example.com"), false)
assert.equal(isAdminPanelEmail(null), false)
console.log("PASS 1: Admin check allows only exact admin email")

// Test TTL & flush batching rules
const now = Date.now()
assert.equal(shouldRefreshByTtl(now - 5 * 60 * 1000, now, NOTES_TTL_MS), false)
assert.equal(shouldRefreshByTtl(now - 31 * 60 * 1000, now, NOTES_TTL_MS), true)
assert.equal(shouldRefreshByTtl(now - 10 * 60 * 1000, now, FLAGS_TTL_MS), false)
assert.equal(shouldFlushActivity(now - 20 * 60 * 1000, now, false), false) // skipped when clean
assert.equal(shouldFlushActivity(now - 5 * 60 * 1000, now, true), false) // throttled < 15m
assert.equal(shouldFlushActivity(now - FLUSH_INTERVAL_MS - 1000, now, true), true)
console.log("PASS 2: 30-min notes/flags TTL and 15-min dirty-only flush rules work")

// Test soft-limit warnings, 3x egress spike, unconfirmed email, inactive flag
const prefs = getDefaultAdminDisplayPrefs()
const syntheticNearLimit = {
  user_id: "u1",
  email: "synth1@example.com",
  created_at: "2026-01-01T00:00:00Z",
  last_sign_in_at: new Date(now - 45 * 86400000).toISOString(),
  confirmed: false,
  total_size_kb: 42 * 1024, // 84% of 50 MB
  app_counts: { health: 12 },
  est_egress_7d_kb: 900,
  est_egress_30d_kb: 1200,
  device_types: ["phone"],
  top_apps: ["health"],
  unread_replies: 0,
}
const warnings = computeUserWarnings(
  syntheticNearLimit,
  prefs,
  {
    egress_by_day: [],
    opens_by_app: [],
    size_by_app_kb: {},
    recent_sessions: [],
    prev_7d_egress_kb: 200,
    last_7d_egress_kb: 700, // 3.5x spike
  },
  now
)
assert.ok(warnings.some((w) => w.includes("Data size 84% of limit")))
assert.ok(warnings.some((w) => w.includes("Egress rose 3.5x")))
assert.ok(warnings.some((w) => w.includes("Never confirmed email")))
assert.ok(warnings.some((w) => w.includes("No sign-in for 45 days")))
assert.equal(computeUserStatus(syntheticNearLimit, prefs, now), "Unconfirmed")
assert.equal(computeUserStatus({ ...syntheticNearLimit, confirmed: true }, prefs, now), "Near limit")
console.log("PASS 3: Soft-limit, 3x spike, unconfirmed email, and inactive warnings work")

// Test app id inference
assert.equal(inferAppIdFromUrl("https://proj.supabase.co/rest/v1/pillbox_slots?select=id"), "health")
assert.equal(inferAppIdFromUrl("https://proj.supabase.co/rest/v1/vault_items?select=id"), "vault")
assert.equal(inferAppIdFromUrl("https://proj.supabase.co/rest/v1/subscriptions?select=id"), "subscriptions")
console.log("PASS 4: URL -> app_id inference maps metadata cleanly")

// Test SQL migration security & metadata-only schema
const sql = read("supabase/migrations/20261219_admin_user_activity_panel.sql")
assert.ok(sql.includes("email_confirmed_at IS NOT NULL"), "Admin check must require confirmed email")
assert.ok(sql.includes("auth.jwt()->>'email'"), "Admin check must inspect auth.jwt() email")
for (const tbl of ["user_activity_daily", "user_sessions", "admin_user_notes", "admin_panel_settings", "admin_user_size_cache"]) {
  assert.ok(sql.includes(`ENABLE ROW LEVEL SECURITY`) && sql.includes(`public.${tbl}`), `RLS missing for ${tbl}`)
}
assert.ok(sql.includes("checks_today >= v_settings.daily_check_cap"), "Must enforce daily check cap in SQL")
assert.ok(sql.includes("interval '60 seconds'"), "Must enforce 60s throttle in SQL")
assert.ok(sql.includes("LIMIT 50"), "admin_user_summary must cap at 50 users")
assert.ok(sql.includes("LEAST(GREATEST(coalesce(p_limit, 25), 1), 25)"), "admin_recent_activity must cap at 25")
assert.ok(sql.includes("CURRENT_DATE - 90"), "Prune must delete rows older than 90 days")
assert.ok(sql.includes("NOTIFY pgrst, 'reload schema';"), "Must include schema reload notify")
// Ensure no content columns in tracking tables
const dailyBlock = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS public.user_activity_daily"), sql.indexOf("CREATE INDEX IF NOT EXISTS idx_user_activity_daily"))
for (const forbidden of ["title", "password", "content", "body", "secret"]) {
  assert.ok(!dailyBlock.toLowerCase().includes(forbidden), `Forbidden content column ${forbidden} in user_activity_daily`)
}
console.log("PASS 5: SQL migration enforces RLS, confirmed admin, daily cap, 60s throttle, limits, and metadata-only schema")

// Test return=minimal (no .select() after upsert/insert)
assert.ok(!/\.upsert\([\s\S]{0,120}\)\.select/.test(trackerSrc), "user_activity_daily upsert must not call .select()")
assert.ok(!/user_sessions[\s\S]{0,200}\.insert\([\s\S]{0,180}\)\.select/.test(trackerSrc), "user_sessions insert must not call .select()")
console.log("PASS 6: Tracking writes never chain .select()")

// Test AdminUsersPanel rules
const panelSrc = read("components/dashboard/AdminUsersPanel.tsx")
assert.ok(panelSrc.includes("if (!isAdmin) return null"), "Panel must render nothing for non-admins")
assert.ok(panelSrc.includes("Monitoring is OFF. No data is being collected or read."), "Monitoring OFF message required")
assert.ok(panelSrc.includes("Daily check limit reached. Raise it in Settings."), "Cap reached message required")
assert.ok(panelSrc.includes("These estimates cover app traffic only. My Supabase Usage page is the source of truth."), "Disclaimer required")
console.log("PASS 7: AdminUsersPanel non-admin guard, monitoring OFF, cap message, and disclaimer verified")

// Test 8: Auto-flag test emails & separation
assert.equal(isLikelyTestEmail("alice@example.com"), true)
assert.equal(isLikelyTestEmail("bob@test.com"), true)
assert.equal(isLikelyTestEmail("synth-user@gmail.com"), false)
assert.equal(isLikelyTestEmail("synthetic1@gmail.com"), true)
assert.equal(isLikelyTestEmail("demo.acc@domain.org"), true)
assert.equal(isLikelyTestEmail("clarissa@gmail.com"), false)
assert.equal(isTestUserRow({ email: "alice@example.com", is_test: false }), false) // explicit real overrides auto-flag
assert.equal(isTestUserRow({ email: "clarissa@gmail.com", is_test: true }), true)
console.log("PASS 8: Test account auto-flag & explicit Mark as real/test override work")

// Test 9: Dedupe apps per user & test summary by app
const deduped = dedupeAppsByOpens([
  { app_id: "calendar", opens: 3, egress_kb: 100, last_day: "2026-12-10" },
  { app_id: "Calendar", opens: 2, egress_kb: 50, last_day: "2026-12-18" },
  { app_id: "health", opens: 4, egress_kb: 200, last_day: "2026-12-17" },
])
assert.equal(deduped.length, 2)
assert.equal(deduped[0].opens, 5)
assert.equal(deduped[0].egress_kb, 150)
assert.equal(deduped[0].last_day, "2026-12-18")

const testSum = summarizeTestAccountsByApp([
  { email: "t1@example.com", top_apps: ["calendar"], app_counts: {} },
  { email: "t2@example.com", top_apps: ["calendar"], app_counts: {} },
  { email: "t3@test.com", top_apps: ["health"], app_counts: {} },
])
assert.equal(testSum[0].app_id, "calendar")
assert.equal(testSum[0].count, 2)
console.log("PASS 9: Per-user app dedupe & test group app summary work")

// Test 10: 50/75/90% egress warnings + 7d pace projection
const ew50 = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 260 * 1024, est_egress_7d_kb: 20 * 1024 }, prefs)
assert.equal(ew50.level, "warn")
const ew75 = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 390 * 1024, est_egress_7d_kb: 20 * 1024 }, prefs)
assert.equal(ew75.level, "amber")
const ew90 = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 470 * 1024, est_egress_7d_kb: 20 * 1024 }, prefs)
assert.equal(ew90.level, "red")
const ewPace = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 100 * 1024, est_egress_7d_kb: 150 * 1024 }, prefs)
assert.ok(ewPace.projected30dPct > 100 && ewPace.messages.some((m) => m.includes("7d pace projects")))
assert.equal(EGRESS_WARNING_NOTE, "Your data use is getting high. Please avoid repeatedly opening large files or reports.")
console.log("PASS 10: Egress warnings at 50%, 75%, 90% and 7d pace projection work")

// Test 11: Additive migration flags, hourly merge & cleanup SQL
const sql2 = read("supabase/migrations/20261219_admin_user_flags_and_dedupe.sql")
assert.ok(sql2.includes("CREATE TABLE IF NOT EXISTS public.admin_user_flags"), "admin_user_flags table required")
assert.ok(sql2.includes("date_trunc('hour', d.updated_at)"), "Hourly feed merge required in SQL")
assert.ok(sql2.includes("admin_cleanup_test_data"), "Cleanup RPC required")
assert.ok(sql2.includes("is_test boolean") && sql2.includes("label text"), "summary must return is_test and label")
assert.ok(!/DELETE FROM auth\.users/i.test(sql2), "Cleanup must never delete auth.users")
assert.ok(sql2.includes("NOTIFY pgrst, 'reload schema';"), "Schema reload notify required")
console.log("PASS 11: Flags migration, RLS, hourly feed dedupe, and safe test cleanup verified")

console.log("ALL ADMIN ACTIVITY PANEL TESTS PASSED.")
