# My Notes, Health Issues Customization & SLH Menu — Notes

No personal or health data is included in this file.

## Design choices (safest simple defaults)
1. **My Notes standalone page (`components/health-notes-page.tsx`)**
   - Uses the exact same `health_notes` table and `slh-visit-hub-notes` cache as Doctor Visit Hub (single source of truth).
   - Graceful fallback preserves `note_type`, `tags`, and `issue_id` locally until the additive SQL migration is executed in Supabase.
   - `/?page=type-health-records&tab=notes` and `type-visit-hub-notes` both open the standalone My Notes page.

2. **Health Issues customization**
   - `full_writeup`, `custom_fields`, and `visible_sections` are additive columns on `health_issues` with graceful fallback before migration.
   - `health_issue_templates` is a new per-user RLS table with localStorage cache fallback.
   - Applying any starter or custom template intentionally leaves the **Title** input empty so users enter their own title.
   - Editable lists (`Manage lists`) persist per user in `localStorage` so zero extra Supabase queries are added.

3. **SLH Menu & Logo tap action**
   - Built dynamically from `FAVORITABLE_PAGES` (`lib/slh-menu-config.ts`), with a dev-time `findMissingSlhMenuPages()` check.
   - `Settings > Appearance > Logo tap action` defaults to `Open menu`; `Go to Dashboard` remains one tap away inside the menu or by switching the setting.
   - Navigation uses the central `handleNavigate` / `router.push` flow so PIN lock and Module Access are respected.

4. **SQL migration**
   - File: `supabase/migrations/20261218_my_notes_health_issues_templates.sql`
   - Idempotent (`IF NOT EXISTS`, `DROP POLICY IF EXISTS` before `CREATE POLICY`, ends with `NOTIFY pgrst, 'reload schema';`).
