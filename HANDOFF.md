# SecureLifeHub — Engineering Handoff Guide

> **Security Notice:** This document contains **no secrets, tokens, API keys, or personal data**. All environment variable and secret entries list **names only**.

---

## 1. Overview & App Inventory

SecureLifeHub (SLH) is a multi-module personal life hub built with **Next.js 16 (App Router, Turbopack)**, **React 19**, **Tailwind CSS**, and **Supabase** (Postgres + Auth + RLS + Storage + Edge Functions), deployed to Netlify. Every user's data is isolated with Row Level Security (RLS).

### Standalone Pages (`app/`)
- **`/` (`app/page.tsx`)** — Main authenticated shell hosting the Dashboard (Core Apps, Quick Tools, sticky Favorites bar, Today/Coming up strips, Insights widgets, Admin Egress bar, Guided Tour) and SPA-style module views (`?page=...`).
- **`/admin` (`app/admin/page.tsx`)** — Admin-only control center reusing the Users panel (`Check now`, Invite, Create user, account actions, App access), Users & Egress Settings (Quick Tips + tooltips), App Access Control, Showcase Admin Settings, and Admin Panel Help as collapsible sections.
- **`/calendar` (`app/calendar/page.tsx`)** — Central Calendar merging Google Calendar events, private per-user **Local Calendar** events (`calendar_local_events`), Health Appointments, Correspondence markers, and dated To-Do tasks. Supports Month, Week, Year, and Upcoming views, verified Google writes, Copy/Move between Google & Local, Print/PDF export, section mapping, medication privacy guards (default OFF), and the Google Calendar/Tasks Setup Guide.
- **`/doctor-visit-hub` (`app/doctor-visit-hub/page.tsx`)** — Unified Doctor Visit workspace offering both **Visit Mode** (Before/During/After workflow, Scope switch, condensed cards) and **Classic Visit Hub** sharing a 13-section registry (`lib/visit-sections-registry.ts`), per-device show/hide/reorder layout, and the shared **Visit Medication List** modal (`VisitMedListModal.tsx`) with Show Doctor phone/print/copy views.
- **`/memories` (`app/memories/page.tsx`)** — Showcase gallery for private family videos/albums using direct Google playback (`youtube-nocookie.com`, `i.ytimg.com`, Drive preview links). Zero video/image bytes pass through Supabase or Netlify. Strict admin-only writes; viewer access respects App Access Control.
- **`/paintings` (`app/paintings/page.tsx`)** — Art Studio YouTube painting gallery with playlist thumbnails, slideshow playback controls (`YouTubeApiPlayer.tsx`), `localStorage`-only resume positions, admin-only YouTube playlist sync Edge Function, and Contact link to the art studio site.
- **`/reset-password` (`app/reset-password/page.tsx`)** — Password reset landing page used by `resetPasswordForEmail` and forced-password-change flows.
- **`/auth/extension-handoff` (`app/auth/extension-handoff/page.tsx`)** — Chrome extension session handoff route (reads session via Supabase client).

### Core Apps & Quick Tools (inside `/` via `lib/sidebar-config.tsx` & `lib/module-registry.ts`)
- **Dashboard (`dashboard`)** — Sticky Favorites icon bar, Today & Coming up strips, Insights widgets (snapshot-driven), Core Apps & Quick Tools tiles with Menu dropdowns, Hide Details privacy toggle, and Admin Egress bar.
- **Vault (`passwords`, `security-audit`, `favorites`, `trash`, `generate-password`)** — Encrypted logins, password generator, Favorites, Deleted items, and Security Audit. Passwords stay strictly private to each user even from admin.
- **Health Hub (`type-health-records` & sub-pages)** — Standalone `HealthAppShell` hosting Overview, Health Issues (14-section case tracker), Condition Explorer (MedlinePlus + Monarch/HPO), Medical Snapshot, Visit Hub Notes/Letters/Referrals/Questions/Summary, Medications, Pill Box (3D hinged lids, Take/Skip/Undo, Supabase sync), Dr. AI, Vitals, Lab Results (deterministic paste importer + optional AI fallback), Health Diary, Energy & Mood, Health Portals, My Doctors & Correspondence Log, Appointments, and Health Insurance.
- **Gym Day Fit Tracker (`type-gdft`)** — Standalone workout, exercise library, scheduled workouts, gyms, and body metrics tracker.
- **Social Security & Medicare (`type-social-security`)** — Benefits, Deposit/Change Ledger, COLA Reconciler, notices/appeals, Medicare Decision File, paperwork uploads (`ss-paperwork` private bucket with signed URLs), and masked sensitive fields.
- **Secure Database (`secure-database`)** — User-defined structured tables, records, insights charts, reports, and Task Architect links.
- **App Dev Journal (`type-app-dev-journal`) & AG Account Tracker (`type-ag-tracker`)** — Project/idea/todo journal with Supabase sync indicator/popover, paid services tracker, and admin-only SLH App Map tab; AG Account Tracker manages accounts, quotas, and history.
- **Sticky Notes (`type-sticky-notes`) & Secure Notes (`type-secure-notes`)** — Notebooks, sections, rich color stickies, checklists, reminders, and source-app tracking.
- **Contacts (`contacts`)** — Private per-user address book with Cards/Compact/Table views, A–Z bar, CSV/vCard import (add-new-only + preview + Undo), duplicates merge, and 30-day Trash.
- **To-Do (`todo`)** — Lists, tags, priorities, subtasks, recurrence, reminders, 30-day Trash, Calendar shortcut & per-task `View on Calendar`, and opt-in incremental-consent **Google Tasks sync** (two-way/one-way, date-only due preserving SLH times, medication exclusion).
- **Home Automation (`home-automation`)** — Devices launcher hub, Scenes checklists, Maintenance/Care reminders, text-only Home Info (smart paste, masked Wi-Fi passwords), and direct browser-to-Home-Assistant WebSocket dashboard (token stored only in device `localStorage`, zero Supabase egress).
- **Budget Manager (`type-budget`), Smart Bill Tracker (`type-bills`), Asset Ledger (`type-assets`), Business Hub (`type-business`), Client Records (`type-clients`), Financial Cards (`type-payment-cards`)** — Personal/business finance modules with optional Bank import (OFF by default).
- **Subscriptions (`type-subscriptions`)** — Recurring subscriptions/renewals tracker with direct service/cancellation URL and notes.
- **Auto (`type-vehicles`, `type-vehicle-docs`, `type-maintenance`)** — Vehicles, registration documents, and maintenance logs.
- **Travel (`type-travel`)** — Trips, itineraries, and travel docs.
- **Goals & Planning (`type-goals`, `type-habits`, `type-tasks`)** — Goals/Timeline, Habit Stack Builder, and Task Architect.
- **Social Life (`type-diary`, `type-social`, `type-social-audit`, `type-digital-life`)** — Diary, Social Media accounts, Security Audit, and Online Presence.
- **Media (`type-media`)** — Secure Pictures & Videos (restricted by default for non-admins).
- **Settings (`settings`)** — Account, Security/Biometrics/Auto-lock, Dashboard Layout & Privacy, Coming up, Insights, Sync Status app picker, Demo/Guided Tour, Appearance, Module Access, Data Management/Backup/Export, and Danger Zone.

---

## 2. Architecture

- **Frontend:** Next.js 16.1.0 (App Router, Turbopack), React 19, TypeScript 5.9, Tailwind CSS 3.4, Radix UI, Lucide icons, Sonner toasts, Recharts.
- **Database & Auth:** Supabase Postgres with Row Level Security (`auth.uid() = user_id` or admin check).
- **Key Core Tables:** `vault_items`, `folders`, `app_settings`, `user_roles`, `user_app_permissions`, `user_app_access`, `user_google_tokens`, `user_google_tasks_tokens`, `calendar_local_events`, `todo_lists`, `todo_tags`, `todo_items`, `contacts`, `contact_categories`, `sticky_notebooks`, `sticky_sections`, `sticky_notes`, `secure_databases`, `database_records`, `database_reports`, `health_profile`, `health_notes`, `health_questions`, `health_letters`, `health_referrals`, `health_issues`, `lab_reports`, `lab_results`, `lab_aliases`, `pillbox_slots`, `med_day_notes`, `ag_tracker_state`, `app_dev_journal_data`, `home_automation_items`, `showcase_items`, `showcase_collections`, `showcase_settings`, `slh_app_map`, `admin_user_flags`, `admin_notes`, `admin_audit_log`, `admin_egress_snapshots`, `user_activity_sessions`, `ss_documents`.
- **Server API Routes (`app/api/`):**
  - Admin: `/api/admin/users`, `/api/admin/users/delete`, `/api/admin/users/reset-password`, `/api/admin/users/revoke-google-calendar`, `/api/admin/users/toggle-disable`
  - Auth & Extension: `/api/auth/complete-password-change`, `/api/auth/extension-handoff`, `/api/extension/download`
  - Google Calendar: `/api/google-calendar/{auth-url,callback,connect,disconnect,status,calendars,events,create-event,update-event,delete-event}`
  - Google Tasks: `/api/google-tasks/{auth-url,callback,connect,disconnect,status,sync}`
  - Health / Reference: `/api/appointment-reminders`, `/api/condition-explorer`, `/api/drug-label`, `/api/hpo/search`, `/api/lab-results-ai`, `/api/rxnorm/suggest`
  - Misc: `/api/vault-favicon`

---

## 3. Ordered SQL Migrations (`supabase/migrations/`)

See [`supabase/ALL_MIGRATIONS_IN_ORDER.md`](supabase/ALL_MIGRATIONS_IN_ORDER.md) for the complete combined idempotent SQL reference.

1. `20261122_doctor_visit_hub.sql` — Doctor Visit Hub core tables (notes, questions, letters, referrals, summaries).
2. `20261122_google_calendar_tokens.sql` — Per-user `user_google_tokens` table with RLS.
3. `20261122_health_attachments_storage.sql` — Private health attachments storage bucket & RLS policies.
4. `20261122_health_hub_audit_complete.sql` — Health Hub audit columns and policies.
5. `20261122_medical_facilities.sql` — Medical facilities schema/updates.
6. `20261122_visit_hub_updates.sql` — Visit Hub additive fields and indexes.
7. `20261126_health_hub_flexible_dropdowns_and_dates.sql` — Flexible SmartSelect options & date fields.
8. `20261127_lab_results.sql` — `lab_reports` and `lab_results` tables with RLS.
9. `20261129_app_settings.sql` — Per-user `app_settings` table (calendar & hub preferences).
10. `20261129_snapshot_profile_customization.sql` — Customizable Snapshot profile schema.
11. `20261130_health_issues.sql` — `health_issues` case tracker table.
12. `20261208_ss_paperwork_and_storage.sql` — `ss_documents` table & private `ss-paperwork` storage bucket.
13. `20261209_user_isolation_admin_and_app_access.sql` — `user_roles`, `user_app_permissions`, `get_user_app_access()` RPC, strict user isolation.
14. `20261211_contacts_app.sql` — `contacts` & `contact_categories` tables with RLS.
15. `20261211_sticky_notes_source_tracking.sql` — `source_app`/`source_screen`/`source_route`/`source_record_id` on `sticky_notes`.
16. `20261211_todo_app.sql` — `todo_lists`, `todo_tags`, `todo_items` tables with RLS.
17. `20261214_ag_tracker_sync.sql` — Cloud sync table for AG Account Tracker.
18. `20261214_med_day_notes.sql` — Per-day medication notes table.
19. `20261214_pillbox.sql` — Initial Pill Box slots table.
20. `20261214_pillbox_v2.sql` — Pill Box v2 additive columns.
21. `20261215_egress_monitor.sql` — Admin egress snapshot storage.
22. `20261216_app_dev_journal_data.sql` — Cloud sync table for App Dev Journal.
23. `20261216_pillbox_sync.sql` — Cross-device Pill Box sync columns/RLS.
24. `20261217_slh_app_map.sql` — `app_admins`, `is_slh_admin()`, and SLH App Map tables.
25. `20261218_home_automation_items.sql` — `home_automation_items` (id, user_id, kind, data jsonb, updated_at) with RLS.
26. `20261218_home_info_text_only.sql` — Text-only Home Info adjustments (keeps legacy storage untouched).
27. `20261218_my_notes_health_issues_templates.sql` — Standalone My Notes & Health Issues templates support.
28. `20261219_admin_account_actions_audit.sql` — `admin_audit_log` for account actions.
29. `20261219_admin_notes_receipts.sql` — Admin notes read receipts.
30. `20261219_admin_user_activity_panel.sql` — Admin activity tracking tables & `admin_user_summary()`.
31. `20261219_admin_user_flags_and_dedupe.sql` — `admin_user_flags` (test vs real accounts) & dedupe.
32. `20261219_fix_admin_summary_ambiguous_user_id.sql` — Fixes ambiguous `user_id` column reference in `admin_user_summary()`.
33. `20261219_readable_emails_directory.sql` — Readable email columns in admin summary/directory.
34. `20261219_user_app_access.sql` — `user_app_access` table and RLS.
35. `20261220_showcase_memories_paintings.sql` — `showcase_items` and `showcase_collections` tables.
36. `20261221_showcase_admin_only_rls.sql` — Strict admin-only write RLS on showcase tables.
37. `20261222_showcase_settings.sql` — `showcase_settings` table for slideshow/playback defaults.
38. `20261223_lab_aliases_index.sql` — Lab analyte alias index/table for paste importer.
39. `20261224_calendar_local_events.sql` — Per-user `calendar_local_events` table with RLS & `(user_id, start_at)` index.
40. `20261225_todo_google_tasks_sync.sql` — Google Tasks sync columns on `todo_items` + `user_google_tasks_tokens` table with RLS.
41. `ADD_EGRESS_SNAPSHOT.sql` — Standalone helper SQL for egress snapshots.

---

## 4. Supabase Edge Functions (`supabase/functions/`)

Deploy each function from the repo root via Supabase CLI (`supabase functions deploy <name>`) OR via **Supabase Dashboard → Edge Functions → Deploy / Paste code**.

1. **`admin-user-actions`**
   - Purpose: Server-side admin account management (`create_user`, `invite_user`, `set_temp_password`, `sign_out_everywhere`, `disable_account`, `enable_account`, `confirm_email`, `resend_confirmation`, `delete_user`). Enforces `caller.email === 'rberube54@gmail.com'` AND `email_confirmed_at IS NOT NULL`, rate-limited 10/min.
   - Required secrets: Uses only Supabase auto-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   - Deploy steps: Supabase Dashboard → Edge Functions → `admin-user-actions` → deploy `supabase/functions/admin-user-actions/index.ts` (verify JWT enabled).

2. **`youtube-playlist-sync`**
   - Purpose: Admin-only YouTube Data API v3 playlist importer for Paintings/Memories (reads up to 40 pages / 2,000 videos).
   - Required secrets: `YOUTUBE_API_KEY` (plus auto-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`).
   - Deploy steps: Supabase Dashboard → Edge Functions → Secrets → add `YOUTUBE_API_KEY` → deploy `supabase/functions/youtube-playlist-sync/index.ts`.

3. **`lab-results-ai`**
   - Purpose: Optional AI fallback for blurry/unparseable lab reports (OFF by default; strips patient identifiers; returns structured JSON only).
   - Required secrets: `GEMINI_API_KEY`.
   - Deploy steps: Supabase Dashboard → Edge Functions → Secrets → add `GEMINI_API_KEY` → deploy `supabase/functions/lab-results-ai/index.ts`.

---

## 5. Environment Variable Names (No Values)

- **Public / Client-visible:** `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_GEMINI_API_KEY` (legacy optional)
- **Server-only (Next.js API Routes / Netlify):** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NODE_ENV`
- **Supabase Edge Function Secrets:** `YOUTUBE_API_KEY`, `GEMINI_API_KEY` (plus auto-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)

---

## 6. Admin Account Enforcement

Admin identity is `rberube54@gmail.com` (confirmed email required) enforced **server-side** in:
- Database RLS & RPCs (`20261209_user_isolation_admin_and_app_access.sql`, `20261215_egress_monitor.sql`, `20261217_slh_app_map.sql`, `20261219_admin_user_activity_panel.sql`, `20261221_showcase_admin_only_rls.sql`)
- Edge Functions (`supabase/functions/admin-user-actions/index.ts`, `supabase/functions/youtube-playlist-sync/index.ts`)
- Server helper (`lib/supabase-admin.ts`)
- UI gating (`app/admin/page.tsx`, `app/memories/page.tsx`, `app/paintings/page.tsx`, `components/header.tsx`, `components/slh-menu-drawer.tsx`, `components/dashboard/AdminUsersPanel.tsx`, `components/dashboard/DashboardTileGrid.tsx`, `components/dashboard/GuidedTourOverlay.tsx`, `lib/admin-activity-tracker.ts`, `lib/slh-app-map-api.ts`)

---

## 7. Local Development, Testing & Build

```bash
# Start dev server (port 3005)
npm run dev

# Type check (must be 0 errors)
npx tsc --noEmit

# Production build (Next.js Turbopack)
npm run build

# Run unit tests (synthetic data only)
node scripts/test-google-tasks-sync.mjs
node scripts/test-calendar-todo-routing.mjs
node scripts/test-local-calendar.mjs
node scripts/test-google-calendar-guide.mjs
node scripts/test-visit-sections-registry.mjs
node scripts/test-lab-paste-importer.mjs
node scripts/test-showcase-memories-paintings.mjs
node scripts/test-insights-registry.mjs
node scripts/test-insights-help-panel.mjs
node scripts/test-coming-up.mjs
node scripts/test-home-assistant.mjs
node scripts/test-home-info-parser.mjs
node scripts/test-admin-activity-panel.mjs
```

---

## 8. Shared Systems Reference

- **Access Control (`isEnabled`):** `lib/user-app-access.ts` / `useAuth().getAppAccess(appId)` combines defaults (17 core/quick apps Full control, restricted apps default `none`) with explicit per-user overrides. `AppDisabledScreen` blocks unauthorized routes.
- **Snapshots (`writeInsightsSnapshot`):** Apps write lightweight (< 5 KB) local snapshots into `localStorage` when opened so Dashboard Insights widgets render with zero extra Supabase queries.
- **Sync Status (`recordSyncStatus`):** Local-only metadata recorder tracking last sync time/ok/error/table per app; configured in Dashboard Settings → Sync Status.
- **Tooltips (`HealthTooltip`):** `components/health-ui/health-tooltip.tsx` — desktop hover & keyboard focus, mobile 450ms long-press, auto-dismiss, Escape/outside tap closes. Respects global helper-tooltip toggle.
- **Help System:** Global `HelpModal` (`components/modals/help-modal.tsx`) mapped via `lib/module-registry.ts` (`MODULE_HELP_SECTIONS` + `EXTRA_HELP_ALIASES`). Insights has a self-contained `InsightsHelpPanel.tsx`. Calendar/Tasks has `GoogleCalendarGuideModal` (`components/google-calendar-setup-guide.tsx`).

---

## 9. Standing Egress Rules

1. Never use `select *` — select only the explicit columns needed.
2. Zero background polling and zero automatic realtime subscriptions.
3. Reuse cached client state and shared stores (`health-store`, shared calendar cache, local snapshots).
4. Tracking/sync writes use `return=minimal` (no `.select()` readback after upsert/insert where avoidable).
5. Admin Users panel reads **nothing** automatically on dashboard open; loads only when admin taps **Check now**.
6. Media playback (Memories/Paintings) streams directly from Google (`youtube-nocookie.com`, `i.ytimg.com`, Drive preview). Home Assistant talks directly from browser to HA over WSS.

---

## 10. Google OAuth Setup (Calendar + Tasks)

1. Open **Google Cloud Console → APIs & Services → Library** and enable:
   - **Google Calendar API**
   - **Google Tasks API**
2. Configure **OAuth consent screen** (External):
   - Add scopes:
     - `https://www.googleapis.com/auth/calendar.readonly`
     - `https://www.googleapis.com/auth/calendar.events`
     - `https://www.googleapis.com/auth/tasks` (requested **only** via incremental consent when user taps **Connect Google Tasks** in To-Do)
   - **Testing mode:** Add each user's Gmail as a test user; tokens expire ~every 7 days and require reconnect.
   - **Published (unverified):** Family/friends see the "Google hasn't verified this app" warning screen → tap **Advanced → Go to Secure Life Hub (unsafe)**. No weekly expiration.
3. Under **Credentials → OAuth 2.0 Client ID (Web application)** add **Authorized redirect URIs**:
   - `https://<your-site>/api/google-calendar/callback`
   - `https://<your-site>/api/google-tasks/callback`
   - (Plus `http://localhost:3005/api/google-calendar/callback` and `http://localhost:3005/api/google-tasks/callback` for local dev)
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Netlify Environment Variables (and `.env.local` locally). Never commit them.
5. Configure the matching connection mode, app name, and help contact in **Calendar → Settings → Admin: Google Calendar Setup Guide**.

---

## 11. Known Issues & Next Steps (from Final Audit)

- **Insights free grid placement with resize handles:** Current Insights layout uses reorderable cards/size pills; full drag-and-drop free grid placement with resize handles is deferred to a future iteration.
- **Live end-to-end verification:** Live browser hover/long-press checks, live Supabase RLS enforcement across two synthetic accounts, and live Google OAuth round-trips for `/api/google-tasks/callback` require manual verification after running migrations and updating redirect URIs.
- **Migrations to run manually in Supabase SQL Editor:**
  - `20261224_calendar_local_events.sql` (if not yet applied)
  - `20261225_todo_google_tasks_sync.sql` (if not yet applied)
- **Additional audit items (3a–3i):** Updated during this handoff audit — check final audit commit messages and status table.
