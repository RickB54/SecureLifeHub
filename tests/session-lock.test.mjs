import test from "node:test"
import assert from "node:assert/strict"

import {
  DEFAULT_AUTO_LOCK_MINUTES,
  SESSION_EXPIRED_MESSAGE,
  formatAutoLockLabel,
  getAutoLockDurationMs,
  isRefreshFailureError,
  parseAutoLockMinutes,
  shouldRefreshSessionOnWake,
} from "../lib/session-lock.ts"

test("Auto-lock setting defaults to 30m and supports 5, 15, 30, 60 and 'When I close the app' (0)", () => {
  assert.equal(DEFAULT_AUTO_LOCK_MINUTES, 30)
  assert.equal(parseAutoLockMinutes(null), 30)
  assert.equal(parseAutoLockMinutes(""), 30)
  assert.equal(parseAutoLockMinutes("5"), 5)
  assert.equal(parseAutoLockMinutes("15"), 15)
  assert.equal(parseAutoLockMinutes("30"), 30)
  assert.equal(parseAutoLockMinutes("60"), 60)
  assert.equal(parseAutoLockMinutes("0"), 0)
  assert.equal(parseAutoLockMinutes("disabled"), 0)

  assert.equal(getAutoLockDurationMs(30), 30 * 60 * 1000)
  assert.equal(getAutoLockDurationMs(5), 5 * 60 * 1000)
  assert.equal(getAutoLockDurationMs(0), null)
  assert.equal(formatAutoLockLabel(0), "When I close the app")
  assert.equal(formatAutoLockLabel(30), "30 minutes (Default)")
})

test("Foreground wake refresh triggers after phone sleep or near-expiry token without polling", () => {
  const now = 1_800_000_000_000
  const freshExpiresAtSec = Math.floor((now + 45 * 60 * 1000) / 1000)
  const nearExpiresAtSec = Math.floor((now + 2 * 60 * 1000) / 1000)

  // Brief tab switch (30s) with fresh token -> no refresh needed
  assert.equal(shouldRefreshSessionOnWake(freshExpiresAtSec, now - 30_000, now), false)

  // Phone slept 10 minutes -> refresh on wake
  assert.equal(shouldRefreshSessionOnWake(freshExpiresAtSec, now - 10 * 60 * 1000, now), true)

  // Token within 5 minutes of expiry -> refresh
  assert.equal(shouldRefreshSessionOnWake(nearExpiresAtSec, now - 10_000, now), true)
})

test("Failed refresh error detection triggers clear sign-in message", () => {
  assert.equal(SESSION_EXPIRED_MESSAGE, "Your login expired. Sign in again.")
  assert.equal(isRefreshFailureError(new Error("Invalid Refresh Token: Already Used")), true)
  assert.equal(isRefreshFailureError({ message: "Refresh Token Not Found" }), true)
  assert.equal(isRefreshFailureError({ message: "JWT expired" }), true)
  assert.equal(isRefreshFailureError(new Error("Failed to fetch")), false)
})
