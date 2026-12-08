"use client"

import { toast } from "sonner"

/**
 * Shared Calendar reminder helper for Social Security & Medicare due dates.
 * - Uses a generic, privacy-safe title (never includes SSN, reference numbers, or file names).
 * - Prevents duplicate reminders using `ssReminderSourceKey`.
 * - Saves to the shared SLH vault calendar (`type: "calendar-event"`) and optionally pushes to Google Calendar if connected.
 */
export async function createSSCalendarReminder({
  sourceKey,
  dateIso,
  genericTitle,
  records,
  addItem,
}: {
  sourceKey: string
  dateIso: string
  genericTitle: string
  records: any[]
  addItem: (item: any) => Promise<any>
}): Promise<{ created: boolean; duplicate?: boolean }> {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return { created: false }
  }

  // Deduplicate against already-loaded vault records (zero extra queries)
  const alreadyExists = (records || []).some(
    (r) =>
      r?.item_metadata?.ssReminderSourceKey === sourceKey &&
      (r?.item_metadata?.date === dateIso || r?.item_metadata?.startDate === dateIso)
  )
  if (alreadyExists) {
    return { created: false, duplicate: true }
  }

  const safeTitle = genericTitle || "Social Security reminder"
  await addItem({
    type: "calendar-event",
    category: "Calendar",
    title: safeTitle,
    item_metadata: {
      date: dateIso,
      startDate: dateIso,
      time: "09:00",
      allDay: true,
      source: "social-security",
      ssReminderSourceKey: sourceKey,
      notes: "Created from Social Security & Medicare module (details kept private inside app).",
    },
  })

  toast.success(`Calendar reminder set for ${dateIso}`)
  return { created: true }
}
