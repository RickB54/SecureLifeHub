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
  getFriendlyNameFromEmail,
  buildFriendlyWarningTemplates,
  buildMailtoHref,
  formatDateTimeLocal,
  formatRelativeHint,
  computePlannedUsersMath,
  migrateAdminDisplayPrefs,
  formatReceiptText,
  findRecentWarningOfKind,
  WHY_THESE_NUMBERS_TEXT,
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
  total_size_kb: 21 * 1024, // 84% of 25 MB recommended limit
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

// Test 10: 50/75/90% egress warnings + 7d pace projection (300 MB default)
const ew50 = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 155 * 1024, est_egress_7d_kb: 20 * 1024 }, prefs)
assert.equal(ew50.level, "warn")
const ew75 = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 230 * 1024, est_egress_7d_kb: 20 * 1024 }, prefs)
assert.equal(ew75.level, "amber")
const ew90 = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 280 * 1024, est_egress_7d_kb: 20 * 1024 }, prefs)
assert.equal(ew90.level, "red")
const ewPace = computeEgressWarning({ user_id: "u1", est_egress_30d_kb: 100 * 1024, est_egress_7d_kb: 90 * 1024 }, prefs)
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

// Test 12: Friendly warning templates fill in name, include freeform & stay <= 500 chars
assert.equal(getFriendlyNameFromEmail("clarissa.smith@example.com"), "Clarissa")
const tpls = buildFriendlyWarningTemplates("clarissa.smith@example.com")
assert.equal(tpls.length, 4)
assert.ok(tpls[0].text.startsWith("Hi Clarissa!"))
assert.ok(tpls[0].text.length <= 500, `Template 0 length ${tpls[0].text.length} exceeds 500`)
assert.ok(tpls[1].text.includes("Hi Clarissa!"))
assert.ok(tpls[2].text.includes("Hi Clarissa!"))
assert.equal(tpls[3].kind, "freeform")
assert.equal(tpls[3].text, "")
console.log("PASS 12: 4 templates (3 friendly + freeform/blank) fill in [Name] and fit 500-char limit")

// Test 13: 7-day repeat guard (warning only, NOT freeform) & receipt formatter
const recentNotes = [
  {
    id: "n1",
    to_user_id: "u1",
    to_email: "clarissa@example.com",
    message: "Test",
    severity: "warning",
    kind: "warning",
    trigger_reason: "egress 55%",
    created_at: new Date(now - 2 * 86400000).toISOString(),
    delivered_at: null,
    read_at: null,
    dismissed_at: null,
    notify_admin_on_read: false,
  },
]
assert.ok(findRecentWarningOfKind(recentNotes, "u1", "warning", now), "Repeat guard must catch warning 2d ago")
assert.equal(findRecentWarningOfKind(recentNotes, "u1", "freeform", now), null, "Repeat guard must NOT block freeform")
assert.equal(findRecentWarningOfKind(recentNotes, "u1", "welcome", now), null, "Different kind should not trigger")
assert.equal(findRecentWarningOfKind(recentNotes, "u1", "warning", now + 10 * 86400000), null, "Older than 7d should not trigger")
const rcpt = formatReceiptText({ email: "clarissa@example.com", sentAt: recentNotes[0].created_at, kind: "warning", message: "Hi Clarissa!" })
assert.ok(rcpt.includes("clarissa@example.com") && rcpt.includes("warning") && rcpt.includes("Hi Clarissa!"))
console.log("PASS 13: 7-day repeat guard (warnings only) and Copy receipt formatter work")

// Test 14: Receipts migration, Sent notes UI, friendly banner (no red)
const sql3 = read("supabase/migrations/20261219_admin_notes_receipts.sql")
assert.ok(sql3.includes("ADD COLUMN IF NOT EXISTS kind text"))
assert.ok(sql3.includes("ADD COLUMN IF NOT EXISTS trigger_reason text"))
assert.ok(sql3.includes("ADD COLUMN IF NOT EXISTS delivered_at timestamptz"))
assert.ok(sql3.includes("last_warning_at timestamptz"))
assert.ok(sql3.includes("admin_sent_notes") && sql3.includes("LEAST(GREATEST(coalesce(p_limit, 25), 1), 25)"))
assert.ok(sql3.includes("NOTIFY pgrst, 'reload schema';"))

const bannerSrc = read("components/dashboard/UserNotesBanner.tsx")
assert.ok(!bannerSrc.includes("bg-rose-"), "User warning banner must use friendly amber/blue, not alarming red")
assert.ok(panelSrc.includes("Send message") && panelSrc.includes("Copy receipt") && panelSrc.includes("Sent notes"))
assert.ok(panelSrc.includes("Send this to ") && panelSrc.includes("Send again?"))
assert.ok(panelSrc.includes("Also keep a copy in my Notifications"))
assert.ok(read("components/dashboard/AdminHelpPanel.tsx").includes("Sending warnings and receipts"))
console.log("PASS 14: Receipts migration, Sent notes UI, friendly banner, and Help section verified")

// Test 15: Recommended defaults, migration (50/500 -> 25/300), planned users math, mailto & timestamps
const oldDef = migrateAdminDisplayPrefs({ softLimitDataMb: 50, softLimitEgressMb: 500 })
assert.equal(oldDef.softLimitDataMb, 25)
assert.equal(oldDef.softLimitEgressMb, 300)
const customKeep = migrateAdminDisplayPrefs({ softLimitDataMb: 40, softLimitEgressMb: 450 })
assert.equal(customKeep.softLimitDataMb, 40)
assert.equal(customKeep.softLimitEgressMb, 450)
const math = computePlannedUsersMath(10, 25, 300)
assert.equal(math.dbLine, "10 users x 25 MB = 250 MB of your 500 MB database (50%)")
assert.equal(math.egressLine, "10 users x 300 MB = 3 GB of your 5 GB egress (60%)")
assert.ok(WHY_THESE_NUMBERS_TEXT.includes("25 MB stored and 300 MB"))
const mailto = buildMailtoHref("clarissa@example.com", "Quick note", "Hi Clarissa & welcome!")
assert.ok(mailto.startsWith("mailto:clarissa%40example.com?subject=Quick%20note&body=Hi%20Clarissa%20%26%20welcome!"))
assert.equal(formatRelativeHint(new Date(now - 2 * 3600000).toISOString(), now), "2h ago")
assert.ok(formatDateTimeLocal(new Date(now).toISOString()).includes(":"))
const dsSrc = read("components/dashboard/DashboardSettingsPanel.tsx")
assert.ok(dsSrc.includes("Users & Egress (Admin)") && dsSrc.includes("AdminUsersSettingsFields") && dsSrc.includes("{isAdmin && ("))
assert.ok(panelSrc.includes("AdminUsersSettingsFields") && panelSrc.includes("Last checked:"))
console.log("PASS 15: Defaults/migration, helper math, mailto encoding, timestamps, and shared settings verified")

// Test 16: Per-user app access (RLS, admin bypass, defaults, batched write, friendly screen)
const accessSrc = read("lib/user-app-access.ts")
const accessMod = ts.transpileModule(
  accessSrc
    .replace(/import \{ useEffect, useState \} from "react"/, "const useEffect = () => {}; const useState = (v) => [v, () => {}];")
    .replace(/import \{ supabase \} from "\.\/supabase"/, "const supabase = {};"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }
).outputText
const accessExports = {}
new Function("exports", accessMod)(accessExports)
const {
  APP_ACCESS_CATALOG,
  isAppEnabledForUser,
  computeDefaultDisabledApps,
  getEnabledAppCount,
} = accessExports

assert.equal(isAppEnabledForUser("passwords", ["passwords"], true), true, "Admin must bypass disabled apps")
assert.equal(isAppEnabledForUser("passwords", ["passwords"], false), false, "Non-admin must be blocked for disabled app")
assert.equal(isAppEnabledForUser("passwords", [], false), true, "Re-enabling restores app")
assert.deepEqual(computeDefaultDisabledApps("all", [], ["a", "b"]), [])
assert.deepEqual(computeDefaultDisabledApps("selected", ["a"], ["a", "b", "c"]), ["b", "c"])
assert.equal(getEnabledAppCount(["calendar", "todo"], 28), 26)
assert.ok(APP_ACCESS_CATALOG.find((a) => a.id === "passwords")?.sensitive === true)
assert.ok(APP_ACCESS_CATALOG.find((a) => a.id === "type-health-records")?.sensitive === true)
assert.ok(APP_ACCESS_CATALOG.find((a) => a.id === "financial-cards")?.sensitive === true)
assert.ok(!/\.upsert\([\s\S]{0,120}\)\.select/.test(accessSrc), "saveUserAppAccessBatch must use return=minimal")

const sql4 = read("supabase/migrations/20261219_user_app_access.sql")
assert.ok(sql4.includes("CREATE TABLE IF NOT EXISTS public.user_app_access"))
assert.ok(sql4.includes("ENABLE ROW LEVEL SECURITY"))
assert.ok(sql4.includes("disabled_app_ids text[]"))
assert.ok(sql4.includes("NOTIFY pgrst, 'reload schema';"))

const disabledScreenSrc = read("components/dashboard/AppDisabledScreen.tsx")
assert.ok(disabledScreenSrc.includes("isn&apos;t enabled for your account. Ask Rick."))
assert.ok(panelSrc.includes("Save app access") && panelSrc.includes("Copy from…") && panelSrc.includes("Enable all") && panelSrc.includes("Disable all"))
console.log("PASS 16: Per-user app access migration, RLS, admin bypass, defaults, and UI verified")

// Test 17: Account actions Edge Function, audit log, /reset-password, and isEnabled wiring
const sql5 = read("supabase/migrations/20261219_admin_account_actions_audit.sql")
assert.ok(sql5.includes("CREATE TABLE IF NOT EXISTS public.admin_audit_log"))
assert.ok(sql5.includes("ENABLE ROW LEVEL SECURITY"))
assert.ok(sql5.includes("admin_get_audit_log") && sql5.includes("LEAST(GREATEST(coalesce(p_limit, 50), 1), 50)"))
assert.ok(sql5.includes("ADD COLUMN IF NOT EXISTS admin_notes text"))
assert.ok(sql5.includes("NOTIFY pgrst, 'reload schema';"))

const edgeSrc = read("supabase/functions/admin-user-actions/index.ts")
assert.ok(edgeSrc.includes("rberube54@gmail.com") && edgeSrc.includes("email_confirmed_at"))
assert.ok(edgeSrc.includes("ALLOWED_ACTIONS") && edgeSrc.includes("targetUserId === caller.id"))
assert.ok(edgeSrc.includes("CALL_TIMESTAMPS.length >= 10"))
assert.ok(edgeSrc.includes("must_change_password") && edgeSrc.includes("crypto.getRandomValues"))
assert.ok(!/console\.log\(.*tempPassword/i.test(edgeSrc), "Edge function must never log temporary password")
assert.ok(edgeSrc.includes("admin_audit_log"))

const resetPageSrc = read("app/reset-password/page.tsx")
assert.ok(resetPageSrc.includes("Choose a new password") && resetPageSrc.includes("updateUser"))
assert.ok(panelSrc.includes("Share this privately. The user must change it at next sign-in."))
assert.ok(panelSrc.includes("60_000") && panelSrc.includes("Admin activity log"))
assert.ok(read("components/dashboard/DashboardTileGrid.tsx").includes("isAppEnabledForAccess"))
assert.ok(read("components/dashboard/InsightsSection.tsx").includes("isAppEnabled"))
assert.ok(read("components/dashboard/AdminUsersSettingsFields.tsx").includes("Require password change after temporary password"))
console.log("PASS 17: Edge Function guards, audit log, /reset-password, 60s temp password, and isEnabled wiring verified")

// Test 18: Complete account management, create_user, readable emails, PASSWORD_RECOVERY fix, popup modals
assert.ok(edgeSrc.includes('"create_user"') && edgeSrc.includes("createUser") && edgeSrc.includes("email_confirm: true"))
const authSrc = read("components/auth-provider.tsx")
assert.ok(authSrc.includes('router.replace("/reset-password")'), "auth-provider must route PASSWORD_RECOVERY to /reset-password")
assert.ok(resetPageSrc.includes("PASSWORD_RECOVERY") && resetPageSrc.includes("exchangeCodeForSession") && resetPageSrc.includes("Send a new link"))
const sql6 = read("supabase/migrations/20261219_readable_emails_directory.sql")
for (const tbl of ["admin_user_notes", "admin_user_flags", "user_app_access", "user_activity_daily", "user_sessions", "admin_audit_log"]) {
  assert.ok(sql6.includes(`ALTER TABLE public.${tbl} ADD COLUMN IF NOT EXISTS email text;`), `Missing email col on ${tbl}`)
}
assert.ok(sql6.includes("CREATE OR REPLACE VIEW public.admin_user_directory"))
assert.ok(sql6.includes("REVOKE ALL ON public.admin_user_directory FROM anon;"))
assert.ok(sql6.includes("REVOKE ALL ON public.admin_user_directory FROM authenticated;"))
assert.ok(sql6.includes("NOTIFY pgrst, 'reload schema';"))
assert.ok(panelSrc.includes("If that email has an account, a reset link is on its way."))
assert.ok(panelSrc.includes("Invite user") && panelSrc.includes("Create user") && panelSrc.includes("Always-visible slim toolbar"))
console.log("PASS 18: create_user, PASSWORD_RECOVERY fix, readable emails, directory view, and popup modals verified")

// Test 19: Fix ambiguous user_id in admin_user_summary & admin RPCs
const sql7 = read("supabase/migrations/20261219_fix_admin_summary_ambiguous_user_id.sql")
assert.ok(sql7.includes("#variable_conflict use_column"), "Must declare #variable_conflict use_column")
assert.ok(sql7.includes("ON CONFLICT ON CONSTRAINT admin_user_flags_pkey DO NOTHING"), "Must use explicit constraint name instead of bare ON CONFLICT (user_id)")
const sql7NoComments = sql7.replace(/^--.*$/gm, "")
assert.ok(!/ON CONFLICT\s*\(\s*user_id\s*\)/i.test(sql7NoComments), "Must not have ambiguous ON CONFLICT (user_id)")
assert.ok(sql7.includes("NOTIFY pgrst, 'reload schema';"))
console.log("PASS 19: Ambiguous user_id fix verified across admin RPCs")

console.log("ALL ADMIN ACTIVITY PANEL TESTS PASSED.")
