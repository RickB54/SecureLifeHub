// Pure session auto-lock and refresh-error helpers (no React/Supabase imports, unit-testable).

export const AUTO_LOCK_STORAGE_KEY = "auto_lock_timeout"
export const DEFAULT_AUTO_LOCK_MINUTES = 30
export const SESSION_EXPIRED_MESSAGE = "Your login expired. Sign in again."
export const LAST_AUTH_ISSUE_KEY = "slh_last_auth_issue"

export type AuthIssueCode = "NO_SESSION" | "REFRESH_REVOKED" | "NETWORK" | "LOCK_CLEARED" | "HANDOFF"

export interface LastAuthIssue {
  code: AuthIssueCode
  time: string
  online: boolean
}

export function formatSessionExpired(code: AuthIssueCode): string {
  return `${SESSION_EXPIRED_MESSAGE} (code: ${code})`
}

export function recordAuthIssue(code: AuthIssueCode): LastAuthIssue {
  const issue: LastAuthIssue = {
    code,
    time: new Date().toISOString(),
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LAST_AUTH_ISSUE_KEY, JSON.stringify(issue))
    } catch {}
  }
  return issue
}

export function loadLastAuthIssue(): LastAuthIssue | null {
  if (typeof window === "undefined") return null
  try {
    const raw = JSON.parse(localStorage.getItem(LAST_AUTH_ISSUE_KEY) || "null")
    if (raw && typeof raw.code === "string" && typeof raw.time === "string") {
      return raw as LastAuthIssue
    }
  } catch {}
  return null
}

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

export function isNetworkAuthError(error: unknown): boolean {
  if (!error) return false
  const msg = String((error as any)?.message || error || "").toLowerCase()
  const status = Number((error as any)?.status || 0)
  if (status >= 500 || status === 0 && msg.includes("fetch")) return true
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("timeout") ||
    msg.includes("offline") ||
    msg.includes("aborted")
  )
}

/**
 * True ONLY for genuine revoked/invalid refresh token errors (400/401 from auth).
 * Never matches network errors, timeouts, 5xx, or transient "jwt expired" access tokens.
 */
export function isRefreshFailureError(error: unknown): boolean {
  if (!error) return false
  if (isNetworkAuthError(error)) return false
  const msg = String((error as any)?.message || error || "").toLowerCase()
  const status = Number((error as any)?.status || 0)
  if (status >= 500) return false
  return (
    msg.includes("refresh token not found") ||
    msg.includes("invalid refresh token") ||
    msg.includes("invalid_refresh_token") ||
    msg.includes("session_not_found") ||
    msg.includes("invalid grant") ||
    ((status === 400 || status === 401) && msg.includes("refresh"))
  )
}

export function shouldRefreshSessionOnWake(
  expiresAtSec?: number | null,
  lastVisibleAtMs?: number | null,
  nowMs: number = Date.now()
): boolean {
  if (lastVisibleAtMs && nowMs - lastVisibleAtMs >= 2 * 60 * 1000) {
    return true
  }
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
