# Pill Box View — Design Notes & Assumptions

This document records implementation decisions and assumptions for Health Hub > Meds > Pill Box View. No real patient or medication data is included.

## 1. Medication Shape, Color & Imprint Storage
- Existing medications in SecureLifeHub are stored in `public.vault_items` with medication attributes inside the `item_metadata` JSONB column (`pillShape`, `pillColor`).
- To remain strictly additive and avoid adding unused medication-only columns to the shared `vault_items` table (which also stores passwords, notes, and cards), the new optional nullable fields `pillSecondaryColor` and `pillImprint` are stored in `item_metadata` alongside `pillShape` and `pillColor`.
- `normalizePillShapeId()` keeps `oblong` distinct from `oval` so users can choose either Oval or Oblong / Caplet, while preserving backward compatibility with all existing saved shapes (`round`, `oval`, `capsule`, `liquid`, `spray`, `inhaler`, `hexagon`, `star`).
- Medications with neither `pillShape` nor `pillColor` explicitly saved default visually to a white round pill with a subtle `set shape/color` link/hint.

## 2. Database Tables & Isolation
- `public.pillbox_settings`: stores per-user `include_afternoon` (default `false`).
- `public.pillbox_slots`: stores `(user_id, medication_id, day_of_week, time_slot, quantity)` with `FOREIGN KEY (medication_id) REFERENCES public.vault_items(id) ON DELETE CASCADE` and no duplicated medication fields.
- `public.pillbox_other_people`, `public.pillbox_other_pills`, `public.pillbox_other_slots`: strictly isolated tables for the "Another Person" tab with **zero** foreign keys to `vault_items` or any health table, and RLS policies restricted to `auth.uid() = user_id`.
- Up to 5 separate people are enforced in the UI and API helper (`MAX_OTHER_PEOPLE = 5`).

## 3. Auto-Fill Policy (Conservative / Never Guess)
- Auto-fill reads only existing `frequency`, `reminders`, and `pillsPerDose` on active (non-archived, non-ended) medications.
- "As needed" / PRN, blank frequencies, non-daily intervals (`Every Other Day`, `Weekly`, `Every 4/6/8 Hours`, `Four Times Daily`, `With Meals`, `Other`), or plain `"Once Daily"` with no morning/afternoon/night time are **never** placed automatically; they are listed under `Not placed: needs manual setup`.
- `"Once Daily - Afternoon"` and `"Three Times Daily"` map to the Afternoon row only when `Include Afternoon` is ON; otherwise they are listed under `Not placed: needs manual setup`.
- Auto-fill produces a preview first; nothing is written to Supabase until the user applies the preview and clicks **Save Layout**.

## 4. Deactivated / Deleted Medications
- Hard deletion cascades automatically in PostgreSQL (`ON DELETE CASCADE`) and is also cleaned from the session cache in the client.
- Archiving a medication or setting a past `endDate` removes its rows from `pillbox_slots` (both on edit/archive and as a safety sweep when opening the Pill Box modal) and displays a small notice.

## 5. Weekly "Taken" Checkboxes
- Stored locally per user and per local Sunday-start week key (`slh_pillbox_taken_<scope>_<YYYY-MM-DD>`) so they reset automatically each week and remain completely separate from Health Hub medication adherence logs (`takenLog` / `skippedLog`).
