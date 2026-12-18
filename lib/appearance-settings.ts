"use client"

import { useEffect, useState } from "react"
import { supabase } from "./supabase"

export type AppearanceLogoAction = "menu" | "dashboard"

export const SLH_LOGO_ACTION_LS_KEY = "slh_logo_tap_action_v1"
export const SLH_RECENT_PAGES_LS_KEY = "slh_recent_pages_v1"
export const SLH_MENU_GROUPS_LS_KEY = "slh_global_menu_groups_v1"

export function getLogoTapAction(): AppearanceLogoAction {
  if (typeof window === "undefined") return "menu"
  try {
    const v = localStorage.getItem(SLH_LOGO_ACTION_LS_KEY)
    return v === "dashboard" ? "dashboard" : "menu"
  } catch {
    return "menu"
  }
}

export function setLogoTapAction(action: AppearanceLogoAction): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(SLH_LOGO_ACTION_LS_KEY, action)
    window.dispatchEvent(new CustomEvent("slh-logo-action-changed", { detail: action }))
  } catch {
    // ignore
  }
}

export function useLogoTapAction(): [AppearanceLogoAction, (next: AppearanceLogoAction) => void] {
  const [action, setAction] = useState<AppearanceLogoAction>("menu")

  useEffect(() => {
    setAction(getLogoTapAction())
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<AppearanceLogoAction>).detail
      setAction(detail === "dashboard" ? "dashboard" : "menu")
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === SLH_LOGO_ACTION_LS_KEY) {
        setAction(e.newValue === "dashboard" ? "dashboard" : "menu")
      }
    }
    window.addEventListener("slh-logo-action-changed", onCustom)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener("slh-logo-action-changed", onCustom)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  const update = (next: AppearanceLogoAction) => {
    setAction(next)
    setLogoTapAction(next)
  }

  return [action, update]
}

export function recordRecentPage(pageId: string): void {
  if (typeof window === "undefined" || !pageId || pageId === "dashboard" || pageId === "settings") return
  try {
    const raw = localStorage.getItem(SLH_RECENT_PAGES_LS_KEY)
    const list: string[] = raw ? JSON.parse(raw) : []
    const cleaned = Array.isArray(list) ? list.filter((x) => typeof x === "string" && x !== pageId) : []
    const next = [pageId, ...cleaned].slice(0, 5)
    localStorage.setItem(SLH_RECENT_PAGES_LS_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

export function getRecentPages(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(SLH_RECENT_PAGES_LS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, 5) : []
  } catch {
    return []
  }
}

/**
 * Optional helper for checking whether the current user is an SLH admin (cached per session).
 * Uses the existing is_slh_admin RPC / app_admins table with zero polling.
 */
let cachedAdminStatus: { userId: string; isAdmin: boolean } | null = null

export async function checkIsSlhAdmin(userId?: string): Promise<boolean> {
  if (!userId) return false
  if (cachedAdminStatus?.userId === userId) return cachedAdminStatus.isAdmin
  try {
    const { data, error } = await supabase
      .from("app_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle()
    const isAdmin = !error && Boolean(data?.user_id)
    cachedAdminStatus = { userId, isAdmin }
    return isAdmin
  } catch {
    return false
  }
}
