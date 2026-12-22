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
  helpSection: string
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
 * Authoritative Help section target for every module in the sidebar/registry.
 * Format: "<helpPageId>" or "health:<healthSubSectionId>".
 */
export const MODULE_HELP_SECTIONS: Record<string, string> = {
  dashboard: "intro",
  calendar: "calendar",
  "secure-database": "secure-database",
  "type-app-dev-journal": "knowledge",
  "type-ag-tracker": "knowledge",
  passwords: "passwords",
  "security-audit": "passwords",
  favorites: "passwords",
  trash: "passwords",
  "generate-password": "passwords",
  "type-health-records": "health:overview-tabs",
  "type-health-issues": "health:health-issues",
  "type-condition-explorer": "health:condition-explorer",
  "type-medical-snapshot": "health:snapshot",
  "type-visit-hub-notes": "health:notes-letters-referrals-questions-summary",
  "type-visit-hub-letters": "health:notes-letters-referrals-questions-summary",
  "type-visit-hub-referrals": "health:notes-letters-referrals-questions-summary",
  "type-visit-hub-questions": "health:notes-letters-referrals-questions-summary",
  "type-visit-hub-summary": "health:notes-letters-referrals-questions-summary",
  "type-medications": "health:medications",
  "type-pillbox": "health:medications",
  "type-health-ai": "dr-ai",
  "type-vitals": "health:vitals-bp-reference",
  "type-lab-results": "health:lab-results",
  "type-health-diary": "health:health-insurance-portals-diary",
  "type-energy-mood": "health:health-insurance-portals-diary",
  "type-health-portals": "health:health-insurance-portals-diary",
  "type-doctors": "health:doctors-and-facilities",
  "type-medical": "health:health-insurance-portals-diary",
  "type-gdft": "health:health-insurance-portals-diary",
  "type-vehicles": "auto",
  "type-vehicle-docs": "auto",
  "type-maintenance": "auto",
  "type-travel": "mobility",
  "type-business": "finance",
  "type-clients": "finance",
  "type-payment-cards": "finance",
  "type-assets": "finance",
  "type-bills": "finance",
  "type-budget": "budget",
  "type-media": "media",
  "type-goals": "goals",
  "type-habits": "goals",
  "type-tasks": "task-architect",
  "type-secure-notes": "passwords",
  "type-sticky-notes": "sticky-notes",
  "type-digital-life": "social",
  "type-diary": "social",
  "type-subscriptions": "social",
  "type-social": "social",
  "type-social-audit": "social",
  "home-automation": "home-automation",
  memories: "memories",
  paintings: "paintings",
  settings: "settings",
}

/**
 * Additional non-sidebar page/tab aliases -> Help section target.
 */
export const EXTRA_HELP_ALIASES: Record<string, string> = {
  "financial-cards": "finance",
  subscriptions: "social",
  "google-calendar-setup": "calendar:google-calendar-setup",
  "todo-google-tasks": "todo:todo-google-tasks",
  gdft: "health:health-insurance-portals-diary",
  "social-security-app": "health:social-security-app",
  "type-social-security": "health:social-security-app",
  "app-dev-journal": "knowledge",
  "sticky-notes": "sticky-notes",
  notes: "health:notes-letters-referrals-questions-summary",
  summary: "health:notes-letters-referrals-questions-summary",
  records: "health:health-insurance-portals-diary",
  overview: "health:overview-tabs",
  correspondence: "health:correspondence",
  "type-correspondence": "health:correspondence",
  "archived-items": "health:overview-tabs",
  "health-hub-settings": "health:health-hub-settings",
  "quick-links": "health:health-hub-settings",
  "health-calendar": "calendar",
  "condition-explorer": "health:condition-explorer",
  conditions: "health:condition-explorer",
  "health-issues": "health:health-issues",
  issues: "health:health-issues",
  "lab-results": "health:lab-results",
  labs: "health:lab-results",
  snapshot: "health:snapshot",
  "visit-mode": "health:snapshot",
  "doctor-visit-hub": "health:doctor-visit-hub",
  "type-doctor-visit-hub": "health:doctor-visit-hub",
  appointments: "health:appointments",
  "past-visits": "health:appointments",
  vitals: "health:vitals-bp-reference",
  medications: "health:medications",
  meds: "health:medications",
  pillbox: "health:medications",
  "pill-box": "health:medications",
  "weekly-pill-box": "health:medications",
  "medication-detail": "health:medications",
  doctors: "health:doctors-and-facilities",
  facilities: "health:doctors-and-facilities",
  letters: "health:notes-letters-referrals-questions-summary",
  referrals: "health:notes-letters-referrals-questions-summary",
  questions: "health:notes-letters-referrals-questions-summary",
  "visit-summary": "health:notes-letters-referrals-questions-summary",
  "health-notes": "health:notes-letters-referrals-questions-summary",
  "health-insurance": "health:health-insurance-portals-diary",
  medical: "health:health-insurance-portals-diary",
  "medical-history": "health:health-insurance-portals-diary",
  "health-diary": "health:health-insurance-portals-diary",
  "energy-mood": "health:health-insurance-portals-diary",
  "health-portals": "health:health-insurance-portals-diary",
  timeline: "health:health-insurance-portals-diary",
  checkin: "health:health-insurance-portals-diary",
  "dr-ai": "dr-ai",
  health: "health:overview-tabs",
  "health-records": "health:overview-tabs",
  "task-architect": "task-architect",
  "habit-stack": "goals",
  goals: "goals",
  budget: "budget",
  media: "media",
  "media-vault": "media",
  knowledge: "knowledge",
  diary: "social",
  "pulse-personalizer": "pulse-personalizer",
  "settings-account": "settings-account",
  "settings-security": "settings-security",
  "settings-automation": "settings-automation",
  "settings-appearance": "settings-appearance",
  "settings-recents": "settings-recents",
  "settings-access": "settings-access",
  "settings-test-data": "settings-test-data",
  "settings-data": "settings-data",
  "settings-danger-zone": "settings-danger-zone",
  "settings-mock-data": "settings-mock-data",
  "user-settings": "settings",
  "home-automation": "home-automation",
  "home-devices": "home-automation:home-devices",
  "home-scenes": "home-automation:home-scenes",
  "home-maintenance": "home-automation:home-maintenance",
  "home-info": "home-automation:home-info",
  "home-automation:home-devices": "home-automation:home-devices",
  "home-automation:home-scenes": "home-automation:home-scenes",
  "home-automation:home-maintenance": "home-automation:home-maintenance",
  "home-automation:home-info": "home-automation:home-info",
  "home-automation:home-ha": "home-automation:home-ha",
  "home-ha": "home-automation:home-ha",
  memories: "memories",
  paintings: "paintings",
  "dashboard-insights": "dashboard-insights:insights-overview",
  "insights-overview": "dashboard-insights:insights-overview",
  "insights-add-widget": "dashboard-insights:insights-add-widget",
  "insights-edit": "dashboard-insights:insights-edit",
  "insights-styles": "dashboard-insights:insights-styles",
  "insights-privacy": "dashboard-insights:insights-privacy",
  "insights-snapshots": "dashboard-insights:insights-snapshots",
  "insights-layouts": "dashboard-insights:insights-layouts",
  "insights-per-app": "dashboard-insights:insights-per-app",
  "settings-dashboard-coming-up": "dashboard-insights:coming-up",
  "settings-dashboard-insights": "dashboard-insights:insights-per-app",
  "settings-dashboard-favorites": "dashboard-insights:dashboard-favorites",
  "settings-dashboard-display": "dashboard-insights:dashboard-display",
  "settings-dashboard-privacy": "dashboard-insights:dashboard-privacy",
  "database-actions": "secure-database",
  "data-insights": "secure-database",
  "reporting-engine": "reporting-engine-details",
  "extension-guide": "chrome-extension",
  "chrome-extension": "chrome-extension",
}

export function resolveHelpTarget(pageId?: string | null): { pageId: string; subSectionId: string | null } | null {
  if (!pageId) return null
  const clean = pageId.trim()
  const raw = MODULE_HELP_SECTIONS[clean] || EXTRA_HELP_ALIASES[clean] || null
  if (!raw) return null
  const [page, sub] = raw.split(":")
  return { pageId: page, subSectionId: sub || null }
}

/**
 * Single source of truth derived from sidebarSections for:
 * 1. Startup View Configuration
 * 2. Module Access (lock + mock toggles)
 * 3. Export Vault (per-module checkboxes)
 * 4. Help modal target routing (helpSection)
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
    helpSection: MODULE_HELP_SECTIONS[item.id] || "",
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

const SENSITIVE_SS_KEYS = new Set([
  "ssnLast4",
  "medicareNumberLast4",
  "medicareLast4",
  "referenceNumber",
  "reference_number",
  "trackingNumber",
  "trackingOrFaxRef",
  "ssaConfirmationRef",
])

function stripSensitiveSSFields(value: any): any {
  if (Array.isArray(value)) return value.map(stripSensitiveSSFields)
  if (value && typeof value === "object") {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_SS_KEYS.has(k)) {
        out[k] = v ? "[REDACTED]" : ""
        continue
      }
      out[k] = stripSensitiveSSFields(v)
    }
    return out
  }
  return value
}

/**
 * Builds a clean, grouped, secret-free export bundle for all selected module IDs.
 * NEVER includes user_google_tokens, OAuth tokens, API keys, or secrets.
 * Excludes Social Security Paperwork & sensitive SS numbers unless explicitly opted in.
 */
export function buildModulesExportBundle(
  selectedIds: string[],
  records: any[],
  opts?: { includeSSPaperwork?: boolean; includeSSSensitive?: boolean }
) {
  const selectedSet = new Set(selectedIds)
  const modulesPayload: Record<string, { label: string; section: string; count: number; items: any[] }> = {}

  for (const mod of ALL_REGISTRY_MODULES) {
    if (!mod.exportable || !selectedSet.has(mod.id)) continue
    let vaultRows = getRecordsForItem(mod.id, records || [])
    if (mod.id === "type-social-security" || mod.id === "social-security-app") {
      if (!opts?.includeSSPaperwork) {
        vaultRows = vaultRows.filter((r) => r?.item_metadata?.ssKind !== "document")
      }
      if (!opts?.includeSSSensitive) {
        vaultRows = vaultRows.map(stripSensitiveSSFields)
      }
    }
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
    includesSSPaperwork: Boolean(opts?.includeSSPaperwork),
    includesSSSensitive: Boolean(opts?.includeSSSensitive),
    note: "OAuth tokens (user_google_tokens), API keys, and system secrets are strictly excluded. Social Security Paperwork & sensitive IDs are excluded unless explicitly checked.",
    modules: modulesPayload,
  }
}
