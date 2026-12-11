# ToDo App Implementation Progress

## SQL Status
- **File:** `supabase/migrations/20261211_todo_app.sql`
- **Tables:** `todo_lists`, `todo_tags`, `todo_items` (strict per-user RLS)
- **Status:** Shared with user to run in Supabase SQL Editor.

## Stage Checklist
- [x] **Stage 1 (Done & Pushed):** SQL migration, core ToDo app (`lib/todo-types.ts`, `lib/todo-service.ts`, `components/todo/TodoApp.tsx`), Quick Tools tile + Dashboard open-task count (`HEAD` query).
- [ ] **Stage 2 (In Progress):** Tags, search, sort, filters, drag reorder, bulk actions, recurring tasks, in-app/browser reminders.
- [ ] **Stage 3 (Pending):** Calendar due tasks by date + Tasks shortcut (no Google sync changes), Sticky Notes "From ToDo", Help guide.
- [ ] **Stage 4 (Pending):** Remove Task Architect UI and links (do NOT delete data; report counts).
- [ ] **Stage 5 (Pending):** Diagnose Database dashboard card showing 1 record after delete (check orphaned records + stale cache; ask before deleting any data).

## Next Action
Implement Stage 2 in `components/todo/TodoApp.tsx`, build, commit & push.
