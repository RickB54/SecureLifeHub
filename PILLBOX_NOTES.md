# Pill Box View — Design Notes, Storage Audit & Sync Architecture

This document records implementation decisions, the local-vs-cloud storage audit, and cross-device sync rules for Health Hub > Meds > Pill Box View. No real patient or medication data is included.

## 1. Storage Audit (Local vs Supabase Cloud)

| Item | Storage Location | Synced Across Devices? | Notes |
| --- | --- | --- | --- |
| Medications & pill design (`pillShape`, `pillColor`, `pillSecondaryColor`, `pillImprint`) | Supabase `public.vault_items.item_metadata` (RLS) | Yes | Shared cached vault state; zero extra queries |
| Take / Skip / Undo dose records (`takenLog`, `skippedLog`, `lastTaken`, `nextDose`, `quantity`) | Supabase `public.vault_items.item_metadata` (RLS) | Yes | Written via shared `lib/med-dose-runner.ts` |
| My Pill Box slot placements | Supabase `public.pillbox_slots` (RLS) | Yes | Composite unique key `(user_id, medication_id, day_of_week, time_slot)` + `updated_at` |
| Include Afternoon, Row Order, Door Interaction Warnings, Med Sync Snapshot | Supabase `public.pillbox_settings` (RLS) | Yes | Single row per user (`user_id` PK) + `updated_at` |
| Saved Layout Snapshots / Presets | Supabase `public.pillbox_layouts` (RLS) | Yes | Includes `updated_at` for incremental sync |
| Another Person people, pills, slots & weekly check-offs | Supabase `public.pillbox_other_people`, `pillbox_other_pills`, `pillbox_other_slots` (RLS) | Yes | Hard-isolated from user health tables; `weekly_taken_map` synced on `pillbox_other_people` |
| Grid / Organizer last-used view (`slh_pillbox_last_subview_v1`) | `localStorage` by default; Supabase `pillbox_settings.last_subview` when **"Sync my view preferences across devices"** is ON | Optional (toggle in Options) | Single settings row |
| Recently used medication IDs (`slh_pillbox_recent_meds`) | `localStorage` by default; Supabase `pillbox_settings.recent_med_ids` when **"Sync my view preferences across devices"** is ON | Optional (toggle in Options) | Single settings row |
| Phone Portrait / Landscape layout (`slh_pillbox_phone_layout_v1`) | `localStorage` only | No (per-device on purpose) | Screen orientation preference is device-specific |
| Reduced-motion notice dismissal (`slh_pillbox_rm_notice_dismissed_v1`) | `localStorage` only | No (per-device on purpose) | OS accessibility setting is device-specific |
| Legacy local taken marks (`slh_pillbox_taken_*`) & row order fallback (`slh_pillbox_row_order`) | `localStorage` (legacy) | Offered for one-time upload | Merged into cloud with `updated_at` check (cloud wins on ties); asks confirmation before clearing local keys |
| Offline pending writes queue (`slh_pillbox_offline_queue_v1`) | `localStorage` (temporary buffer) | Flushed to Supabase on reconnect | Cleared automatically once synced |

## 2. Sync & Egress Rules
- **Zero polling, zero realtime subscriptions.**
- Refetch triggers ONLY on: (a) Pill Box open, (b) Meds page open, (c) `visibilitychange` when returning after being hidden **> 60 seconds**, or (d) tapping the **Refresh** button.
- After initial load, incremental fetches request explicit columns only (never `select *`) with `updated_at > last_synced`.
- Writes use one small batched upsert/delete per save.
- Conflict policy: last write wins by `updated_at` (cloud wins on ties); unsaved in-progress drafts (`dirty`) are NEVER silently overwritten (user is prompted first).

## 3. Hard Isolation & Auto-Fill Rules
- `pillbox_other_people`, `pillbox_other_pills`, and `pillbox_other_slots` have zero foreign keys to `vault_items` or any user health table (max 5 people).
- Auto-fill maps only deterministic schedules (`Once Daily - Morning/Afternoon/Bedtime`, `Twice Daily`, `Three Times Daily`); `As needed` / PRN and ambiguous schedules are never auto-placed.
