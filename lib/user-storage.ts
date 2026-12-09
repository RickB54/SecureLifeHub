"use client"

// Keep owner identity out of user-facing mock/demo strings; used only for one-time legacy storage migration.
const OWNER_ID_PARTS = ["rberube54", "gmail.com"]
export const PRIMARY_OWNER_EMAIL = OWNER_ID_PARTS.join("@")

export function isPrimaryOwnerEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase() === PRIMARY_OWNER_EMAIL
}

let activeStorageUserId: string | null = null

export function setActiveStorageUserId(userId: string | null): void {
  activeStorageUserId = userId || null
}

export function getActiveStorageUserId(): string | null {
  return activeStorageUserId
}

export function userScopedKey(userId: string | null | undefined, baseKey: string): string {
  if (!userId) return `anon:${baseKey}`
  return `u:${userId}:${baseKey}`
}

/**
 * Known legacy un-scoped localStorage keys used across SLH, Health Hub, Calendar,
 * Database, Subscriptions, Secure Notes, GDFT, Dev Journal, AG Tracker & Paid Services.
 *
 * ONE-TIME ADMIN-ONLY MIGRATION:
 * Runs ONLY when the signed-in user is the admin (PRIMARY_OWNER_EMAIL).
 * Copies each legacy un-scoped key into `u:<userId>:<key>`, verifies the copy,
 * and removes the old un-scoped key so no other user on this device can ever inherit it.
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
  "journal-paid-services",
  "hub_mock_settings",
  "auto_lock_timeout",
  "biometric_enabled",
  "biometric_id",
  "session_duration_days",
  "passwords_mock_dismissed",
  "passwords_mock_enabled",
  "subs_mock_dismissed",
  "health_mock_dismissed",
  "health_mock_enabled",
  "notes_sections",
  "slh_custom_databases",
  "slh_ui_state",
  "slh_appt_sections_v1",
  "slh_doctors_sections_v1",
  "slh_facilities_expanded_v1",
  "slh_vitals_profile_v1",
  "slh_bp_reference_prefs_v1",
  "slh_glucose_ctx_overrides_v1",
  "slh_cal_filters_panel_open_v1",
  "slh-ag-account-tracker-v1",
  "slh-ag-tracker-agents",
]

const OWNER_LEGACY_PREFIXES = [
  "slh-ag-tracker",
  "slh-ag-account-tracker",
  "slh_paid_services",
  "slh_dashboard_",
  "slh_health_",
  "slh_ss_",
  "slh_calendar_",
  "slh-visit-hub-",
  "slh-journal-",
  "dev_journal",
  "app_dev_journal",
  "med_export_prefs",
  "vitals_pdf_prefs",
]

export function migrateOwnerLocalStorageOnce(userId?: string | null, email?: string | null): void {
  if (typeof window === "undefined" || !userId || !isPrimaryOwnerEmail(email)) return

  // Step 0 safety snapshot: copy current u:<userId>:* keys into pre_mig:<userId>:* once (delete nothing)
  const snapMarker = `slh_pre_mig_snap_v1:${userId}`
  try {
    if (localStorage.getItem(snapMarker) !== "true") {
      const prefix = `u:${userId}:`
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (!k || !k.startsWith(prefix)) continue
        const baseKey = k.slice(prefix.length)
        const backupKey = `pre_mig:${userId}:${baseKey}`
        if (localStorage.getItem(backupKey) === null) {
          const val = localStorage.getItem(k)
          if (val !== null) localStorage.setItem(backupKey, val)
        }
      }
      localStorage.setItem(snapMarker, "true")
    }
  } catch {}

  const markerKey = `slh_owner_ls_migrated_v2:${userId}`
  try {
    if (localStorage.getItem(markerKey) === "true") return

    const keysToMove = new Set<string>(OWNER_LEGACY_EXACT_KEYS)
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (
        !k ||
        k.startsWith("u:") ||
        k.startsWith("pre_mig:") ||
        k.startsWith("anon:") ||
        k.startsWith("sb-") ||
        k.startsWith("slh_owner_ls_migrated") ||
        k.startsWith("slh_pre_mig_snap")
      ) {
        continue
      }
      if (OWNER_LEGACY_PREFIXES.some((p) => k.startsWith(p))) {
        keysToMove.add(k)
      }
    }

    keysToMove.forEach((legacyKey) => {
      const raw = localStorage.getItem(legacyKey)
      if (raw === null) return
      // Keep a permanent pre_mig:<userId>:<key> safety backup copy for admin
      const backupKey = `pre_mig:${userId}:${legacyKey}`
      if (localStorage.getItem(backupKey) === null) {
        localStorage.setItem(backupKey, raw)
      }
      const scoped = userScopedKey(userId, legacyKey)
      // Preserve existing scoped value if already migrated; otherwise copy legacy into scoped
      if (localStorage.getItem(scoped) === null) {
        localStorage.setItem(scoped, raw)
      }
      // Only remove the un-scoped legacy key after confirming BOTH scoped copy and backup copy are readable
      if (localStorage.getItem(scoped) !== null && localStorage.getItem(backupKey) !== null) {
        localStorage.removeItem(legacyKey)
      }
    })

    localStorage.setItem(markerKey, "true")
  } catch {
    // Ignore storage quota errors
  }
}

export function getUserLocalItem(userId: string | null | undefined, baseKey: string): string | null {
  if (typeof window === "undefined" || !userId) return null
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

/** Active-user convenience wrappers (never read un-scoped legacy keys) */
export function getActiveLocalItem(baseKey: string): string | null {
  return getUserLocalItem(activeStorageUserId, baseKey)
}

export function setActiveLocalItem(baseKey: string, value: string): void {
  setUserLocalItem(activeStorageUserId, baseKey, value)
}

export function removeActiveLocalItem(baseKey: string): void {
  removeUserLocalItem(activeStorageUserId, baseKey)
}

export function getActiveSessionItem(baseKey: string): string | null {
  if (typeof window === "undefined" || !activeStorageUserId) return null
  try {
    return sessionStorage.getItem(userScopedKey(activeStorageUserId, baseKey))
  } catch {
    return null
  }
}

export function setActiveSessionItem(baseKey: string, value: string): void {
  if (typeof window === "undefined" || !activeStorageUserId) return
  try {
    sessionStorage.setItem(userScopedKey(activeStorageUserId, baseKey), value)
  } catch {
    // Ignore
  }
}

export function removeActiveSessionItem(baseKey: string): void {
  if (typeof window === "undefined" || !activeStorageUserId) return
  try {
    sessionStorage.removeItem(userScopedKey(activeStorageUserId, baseKey))
  } catch {
    // Ignore
  }
}
