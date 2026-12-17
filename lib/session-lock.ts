// Pure session auto-lock and refresh-error helpers (no React/Supabase imports, unit-testable).

export const AUTO_LOCK_STORAGE_KEY = "auto_lock_timeout"
export const DEFAULT_AUTO_LOCK_MINUTES = 30
export const SESSION_EXPIRED_MESSAGE = "Your login expired. Sign in again."

export const AUTO_LOCK_PRESET_MINUTES = [5, 15, 30, 60, 0] as const

export function parseAutoLockMinutes(raw?: string | number | null): number {
  if (raw === null || raw === undefined || raw === "") {
    return DEFAULT_AUTO_LOCK_MINUTES
  }
  const s = String(raw).trim().toLowerCase()
  if (s === "0" || s === "disabled" || s === "close" || s === "never") {
    return 0
  }
  const num = Number(s)
  if (!Number.isFinite(num) || num < 0) {
    return DEFAULT_AUTO_LOCK_MINUTES
  }
  return num
}

export function getAutoLockDurationMs(minutes: number): number | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null
  return Math.round(minutes * 60 * 1000)
}

export function formatAutoLockLabel(minutes: number): string {
  if (minutes <= 0) return "When I close the app"
  if (minutes < 1) return `${Math.round(minutes * 60)} seconds`
  if (minutes === 30) return "30 minutes (Default)"
  return `${minutes} minutes`
}

export function isRefreshFailureError(error: unknown): boolean {
  if (!error) return false
  const msg = String((error as any)?.message || error || "").toLowerCase()
  return (
    msg.includes("refresh token not found") ||
    msg.includes("invalid refresh token") ||
    msg.includes("invalid_refresh_token") ||
    msg.includes("already used") ||
    msg.includes("session_not_found") ||
    msg.includes("jwt expired") ||
    msg.includes("invalid grant")
  )
}

export function shouldRefreshSessionOnWake(
  expiresAtSec?: number | null,
  lastVisibleAtMs?: number | null,
  nowMs: number = Date.now()
): boolean {
  // Refresh if the device was away/asleep for >= 2 minutes
  if (lastVisibleAtMs && nowMs - lastVisibleAtMs >= 2 * 60 * 1000) {
    return true
  }
  // Or if access token expires within 5 minutes
  if (expiresAtSec && expiresAtSec * 1000 - nowMs <= 5 * 60 * 1000) {
    return true
  }
  return false
}

export function pauseAutoLockForAsyncWork(): () => void {
  if (typeof window === "undefined") return () => {}
  window.dispatchEvent(new CustomEvent("autoLockSuspend"))
  let released = false
  return () => {
    if (released) return
    released = true
    window.dispatchEvent(new CustomEvent("autoLockResume"))
  }
}
