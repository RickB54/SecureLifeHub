# ToDo App Implementation Progress

## SQL Status
- **File:** `supabase/migrations/20261211_todo_app.sql`
- **Tables:** `todo_lists`, `todo_tags`, `todo_items` (strict per-user RLS)
- **Status:** Shared with user to run in Supabase SQL Editor.

## Stage Checklist
- [x] **Stage 1 (Done & Pushed — `3b4979d`):** SQL migration, core ToDo app, Quick Tools tile + Dashboard open-task count.
- [x] **Stage 2 (Done & Pushed — `0d95c65`):** Tags, search, sort, filters, drag reorder, bulk actions, recurring tasks, in-app/browser reminders.
- [x] **Stage 3 (Done & Pushed):** Calendar due tasks by date + Tasks shortcut (no Google sync changes), Sticky Notes "From ToDo", Help guide.
- [ ] **Stage 4 (In Progress):** Remove Task Architect UI and links (do NOT delete data; report counts: 0 rows across all users).
- [ ] **Stage 5 (Pending):** Diagnose Database dashboard card showing 1 record after delete (root cause found: `updateDatabase` never deletes removed rows from `database_records`; ask before deleting leftover row).

## Next Action
Complete Stage 4 (remove Task Architect UI/links, redirect `type-tasks` to `TodoApp`), build, commit & push.
