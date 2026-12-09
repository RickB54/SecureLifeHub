"use client"

export const PRIMARY_OWNER_EMAIL = "rberube54@gmail.com"

export function isPrimaryOwnerEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase() === PRIMARY_OWNER_EMAIL
}

export function userScopedKey(userId: string | null | undefined, baseKey: string): string {
  if (!userId) return `anon:${baseKey}`
  return `u:${userId}:${baseKey}`
}

/**
 * Known legacy un-scoped localStorage keys used across SLH, GDFT, Dev Journal, AG Tracker & Paid Services.
 * For the primary owner (rberube54@gmail.com), these are automatically copied (non-destructively)
 * into user-scoped keys on first load so zero local-only data is ever lost.
 */
const OWNER_LEGACY_EXACT_KEYS = [
  "gdft_unitSystem",
  "gdft_timerSound",
  "gdft_timerVibration",
  "gdft_notificationSound",
  "gdft_notificationVibration",
  "gdft_defaultRestTime",
  "gdft_testingModeEnabled",
  "gdft_testOverrides",
  "gdft_voiceLoggingEnabled",
  "gdft_showScrollToTopButton",
  "gdft_stickyExerciseSummary",
  "workout_notifications_sent",
  "lastSmartwatchSync",
  "projects",
  "ideas",
  "todos",
  "journal-shared-options",
  "journal-last-record",
  "journal-settings",
  "hub_mock_settings",
  "auto_lock_timeout",
  "biometric_enabled",
  "biometric_id",
  "session_duration_days",
  "passwords_mock_dismissed",
  "passwords_mock_enabled",
]

const OWNER_LEGACY_PREFIXES = [
  "slh-ag-tracker",
  "slh_paid_services",
  "slh_dashboard_",
  "slh_health_",
  "slh_ss_",
  "slh_calendar_",
  "slh-journal-",
  "dev_journal",
  "app_dev_journal",
]

export function migrateOwnerLocalStorageOnce(userId?: string | null, email?: string | null): void {
  if (typeof window === "undefined" || !userId || !isPrimaryOwnerEmail(email)) return
  const markerKey = `slh_owner_ls_migrated_v1:${userId}`
  try {
    if (localStorage.getItem(markerKey) === "true") return

    const keysToCopy = new Set<string>(OWNER_LEGACY_EXACT_KEYS)
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || k.startsWith("u:") || k.startsWith("anon:") || k.startsWith("sb-")) continue
      if (OWNER_LEGACY_PREFIXES.some((p) => k.startsWith(p))) {
        keysToCopy.add(k)
      }
    }

    keysToCopy.forEach((legacyKey) => {
      const scoped = userScopedKey(userId, legacyKey)
      // Only copy if scoped key doesn't already exist; never overwrite or delete legacy key
      if (localStorage.getItem(scoped) === null) {
        const raw = localStorage.getItem(legacyKey)
        if (raw !== null) {
          localStorage.setItem(scoped, raw)
        }
      }
    })

    localStorage.setItem(markerKey, "true")
  } catch {
    // Ignore storage quota errors
  }
}

export function getUserLocalItem(userId: string | null | undefined, baseKey: string): string | null {
  if (typeof window === "undefined") return null
  try {
    return localStorage.getItem(userScopedKey(userId, baseKey))
  } catch {
    return null
  }
}

export function setUserLocalItem(userId: string | null | undefined, baseKey: string, value: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    localStorage.setItem(userScopedKey(userId, baseKey), value)
  } catch {
    // Ignore storage quota errors
  }
}

export function removeUserLocalItem(userId: string | null | undefined, baseKey: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    localStorage.removeItem(userScopedKey(userId, baseKey))
  } catch {
    // Ignore
  }
}
