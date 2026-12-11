---
trigger: always_on
---

# SecureLifeHub Standing Rules

Follow these rules on every request in this workspace:

1. **Supabase egress:** Keep it low. Reuse cached data, select only the columns needed (never `select *`), and add no polling or duplicate fetches. Warn the user first if a change would noticeably increase egress.
2. **GitHub:** When done, commit and push all changes, tracked and untracked. First check `git status` and staged diffs to ensure no secrets, `.env` files, database exports, `backup/` folders, or personal data are included. Flag any and leave them out.
3. **Verify:** Review every changed and new file, run `npx tsc --noEmit` and `npm run build` (plus extension build/package if extension files changed), and confirm `git status` is clean and that the push succeeded. Explicitly report anything that could not be verified automatically.
