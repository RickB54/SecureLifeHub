"use client"

import { Suspense, useEffect, useRef } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import {
  initUserActivityTracking,
  recordAppOpen,
  resetActivityTrackingState,
} from "@/lib/admin-activity-tracker"

const IGNORED_APP_IDS = new Set([
  "",
  "dashboard",
  "home",
  "admin",
  "login",
  "reset-password",
  "auth",
  "extension-handoff",
  "not-found",
])

export function resolveTrackedAppId(pathname: string | null, pageParam: string | null): string | null {
  const path = String(pathname || "/").trim().toLowerCase()
  const page = String(pageParam || "").trim().toLowerCase()

  let raw = ""
  if (path === "/" || path === "") {
    raw = page
  } else {
    raw = path.replace(/^\/+/, "").split("/")[0] || ""
  }

  if (!raw || IGNORED_APP_IDS.has(raw) || raw.startsWith("admin")) return null
  return raw.slice(0, 32)
}

function GlobalAppActivityTrackerInner() {
  const { user, loading } = useAuth()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const pageParam = searchParams?.get("page") ?? null
  const userId = user?.id ?? null

  const readyUserIdRef = useRef<string | null>(null)
  const lastTrackedKeyRef = useRef<string | null>(null)
  const latestRouteRef = useRef<{ pathname: string | null; pageParam: string | null }>({
    pathname,
    pageParam,
  })

  useEffect(() => {
    latestRouteRef.current = { pathname, pageParam }
  }, [pathname, pageParam])

  useEffect(() => {
    if (loading) return
    if (!userId) {
      readyUserIdRef.current = null
      lastTrackedKeyRef.current = null
      resetActivityTrackingState()
      return
    }

    let active = true
    void initUserActivityTracking(userId).then(() => {
      if (!active) return
      readyUserIdRef.current = userId
      const appId = resolveTrackedAppId(latestRouteRef.current.pathname, latestRouteRef.current.pageParam)
      if (!appId) {
        lastTrackedKeyRef.current = null
        return
      }
      const key = `${userId}:${appId}`
      if (lastTrackedKeyRef.current !== key) {
        lastTrackedKeyRef.current = key
        recordAppOpen(appId)
      }
    })

    return () => {
      active = false
    }
  }, [userId, loading])

  useEffect(() => {
    if (loading || !userId || readyUserIdRef.current !== userId) return
    const appId = resolveTrackedAppId(pathname, pageParam)
    if (!appId) {
      lastTrackedKeyRef.current = null
      return
    }
    const key = `${userId}:${appId}`
    if (lastTrackedKeyRef.current === key) return
    lastTrackedKeyRef.current = key
    recordAppOpen(appId)
  }, [userId, loading, pathname, pageParam])

  return null
}

export function GlobalAppActivityTracker() {
  return (
    <Suspense fallback={null}>
      <GlobalAppActivityTrackerInner />
    </Suspense>
  )
}
