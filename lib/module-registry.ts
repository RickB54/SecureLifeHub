"use client"

import type React from "react"
import { sidebarSections } from "@/lib/sidebar-config"
import { getRecordsForItem } from "@/lib/export-utils"

export interface RegistryModule {
  id: string
  label: string
  icon: React.ReactNode
  sectionId: string
  sectionTitle: string
  sectionColor: string
  lockable: boolean
  supportsMockData: boolean
  exportable: boolean
}

export interface RegistryGroup {
  id: string
  title: string
  color: string
  items: RegistryModule[]
}

/**
 * Modules that actually implement demo/mock data in the app.
 * Module Access shows a mock-data toggle ONLY for these modules.
 */
export const MODULES_WITH_MOCK_DATA = new Set<string>([
  "passwords",
  "type-health-records",
  "type-goals",
  "type-tasks",
  "type-subscriptions",
  "type-budget",
  "type-payment-cards",
  "type-diary",
  "type-vehicles",
  "type-secure-notes",
  "secure-database",
])

const NON_LOCKABLE_IDS = new Set<string>(["dashboard", "settings"])
const NON_EXPORTABLE_IDS = new Set<string>([
  "dashboard",
  "settings",
  "favorites",
  "trash",
  "generate-password",
])

/**
 * Single source of truth derived from sidebarSections for:
 * 1. Startup View Configuration
 * 2. Module Access (lock + mock toggles)
 * 3. Export Vault (per-module checkboxes)
 */
export const MODULE_REGISTRY_GROUPS: RegistryGroup[] = sidebarSections.map((sec) => ({
  id: sec.id,
  title: sec.title,
  color: sec.color,
  items: sec.items.map((item) => ({
    id: item.id,
    label: item.label.replace(/\n/g, " "),
    icon: item.icon,
    sectionId: sec.id,
    sectionTitle: sec.title,
    sectionColor: sec.color,
    lockable: !NON_LOCKABLE_IDS.has(item.id),
    supportsMockData: MODULES_WITH_MOCK_DATA.has(item.id),
    exportable: !NON_EXPORTABLE_IDS.has(item.id),
  })),
}))

export const ALL_REGISTRY_MODULES: RegistryModule[] = MODULE_REGISTRY_GROUPS.flatMap((g) => g.items)

const FORBIDDEN_SECRET_KEYS = new Set<string>([
  "access_token",
  "refresh_token",
  "oauth_token",
  "google_access_token",
  "google_refresh_token",
  "user_google_tokens",
  "api_key",
  "apikey",
  "gemini_api_key",
  "resend_api_key",
  "supabase_service_role_key",
  "service_role_key",
  "private_key",
  "client_secret",
])

/**
 * Recursively strips OAuth tokens, API keys, and secret fields from exported data.
 * Never exports user_google_tokens or credentials outside user-authored vault records.
 */
export function stripSecretsFromExport(value: any): any {
  if (value === null || value === undefined) return value
  if (Array.isArray(value)) return value.map(stripSecretsFromExport)
  if (typeof value === "object") {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
      const lower = k.toLowerCase()
      if (FORBIDDEN_SECRET_KEYS.has(lower) || lower.includes("oauth") || lower.includes("refresh_token")) {
        continue
      }
      out[k] = stripSecretsFromExport(v)
    }
    return out
  }
  return value
}

/**
 * Safely collects localStorage-backed module data (excluding tokens/API keys) for Export Vault.
 */
function readLocalModuleData(moduleId: string): any[] | null {
  if (typeof window === "undefined") return null
  try {
    if (moduleId === "type-ag-tracker") {
      const history = JSON.parse(localStorage.getItem("slh-ag-tracker-history") || "null")
      const carryover = JSON.parse(localStorage.getItem("slh-ag-tracker-carryover") || "null")
      const accounts = JSON.parse(localStorage.getItem("slh-ag-tracker-accounts") || "null")
      const items = [
        history ? { key: "history", data: history } : null,
        carryover ? { key: "carryover", data: carryover } : null,
        accounts ? { key: "accounts", data: accounts } : null,
      ].filter(Boolean)
      return items.length > 0 ? items : []
    }
    if (moduleId === "type-app-dev-journal") {
      const entries: any[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (!k) continue
        if (k.startsWith("dev_journal") || k.startsWith("app_dev_journal") || k.startsWith("slh-journal")) {
          entries.push({ key: k, data: JSON.parse(localStorage.getItem(k) || "null") })
        }
      }
      return entries
    }
    if (moduleId === "type-gdft") {
      const entries: any[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (!k) continue
        if (k.startsWith("gdft_") || k.startsWith("gym_day_")) {
          entries.push({ key: k, data: JSON.parse(localStorage.getItem(k) || "null") })
        }
      }
      return entries
    }
    if (moduleId === "calendar") {
      const settings = JSON.parse(localStorage.getItem("slh_calendar_full_settings_v1") || "null")
      return settings ? [{ type: "calendar_settings", data: settings }] : []
    }
  } catch {
    return []
  }
  return null
}

/**
 * Builds a clean, grouped, secret-free export bundle for all selected module IDs.
 * NEVER includes user_google_tokens, OAuth tokens, API keys, or secrets.
 */
export function buildModulesExportBundle(selectedIds: string[], records: any[]) {
  const selectedSet = new Set(selectedIds)
  const modulesPayload: Record<string, { label: string; section: string; count: number; items: any[] }> = {}

  for (const mod of ALL_REGISTRY_MODULES) {
    if (!mod.exportable || !selectedSet.has(mod.id)) continue
    const vaultRows = getRecordsForItem(mod.id, records || [])
    const localRows = readLocalModuleData(mod.id)
    const combined = [
      ...vaultRows.map(stripSecretsFromExport),
      ...(localRows ? localRows.map(stripSecretsFromExport) : []),
    ]
    modulesPayload[mod.id] = {
      label: mod.label,
      section: mod.sectionTitle,
      count: combined.length,
      items: combined,
    }
  }

  return {
    exportedAt: new Date().toISOString(),
    app: "Secure Life Hub",
    excludesSecrets: true,
    note: "OAuth tokens (user_google_tokens), API keys, and system secrets are strictly excluded.",
    modules: modulesPayload,
  }
}
