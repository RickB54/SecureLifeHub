# ToDo App Implementation Progress

## SQL Status
- **File:** `supabase/migrations/20261211_todo_app.sql`
- **Tables:** `todo_lists`, `todo_tags`, `todo_items` (strict per-user RLS)
- **Status:** Shared with user to run in Supabase SQL Editor.

## Stage Checklist
- [x] **Stage 1 (Done & Pushed — `3b4979d`):** SQL migration, core ToDo app, Quick Tools tile + Dashboard open-task count.
- [x] **Stage 2 (Done & Pushed):** Tags, search, sort, filters, drag reorder, bulk actions, recurring tasks, in-app/browser reminders.
- [ ] **Stage 3 (In Progress):** Calendar due tasks by date + Tasks shortcut (no Google sync changes), Sticky Notes "From ToDo", Help guide.
- [ ] **Stage 4 (Pending):** Remove Task Architect UI and links (do NOT delete data; report counts).
- [ ] **Stage 5 (Pending):** Diagnose Database dashboard card showing 1 record after delete (check orphaned records + stale cache; ask before deleting any data).

## Next Action
Wire Stage 3 (Calendar due tasks + Tasks shortcut, Sticky Notes "From ToDo", Help guide), build, commit & push.
