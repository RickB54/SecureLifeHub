"use client"

import { supabase } from "./supabase"
import {
  BODY_AREA_DEFAULTS,
  DIARY_TRIGGER_DEFAULTS,
  ISSUE_STATUS_OPTIONS,
  ISSUE_TYPE_DEFAULTS,
  TREATMENT_RESULT_OPTIONS,
} from "./health-issues-api"

// ==============================================================================
// CUSTOM FIELDS (stored as custom_fields JSONB on health_issues)
// ==============================================================================

export type CustomFieldType =
  | "short_text"
  | "long_text"
  | "number"
  | "date"
  | "dropdown"
  | "checkbox"
  | "link"

export interface IssueCustomField {
  id: string
  label: string
  type: CustomFieldType
  value: string | number | boolean
  options?: string[] // for dropdown
  includeInPdf?: boolean
  saveToTemplate?: boolean
}

export const CUSTOM_FIELD_TYPE_OPTIONS: Array<{ value: CustomFieldType; label: string }> = [
  { value: "short_text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "dropdown", label: "Dropdown" },
  { value: "checkbox", label: "Checkbox" },
  { value: "link", label: "Link (URL)" },
]

// ==============================================================================
// EDITABLE LISTS ("Manage lists")
// ==============================================================================

export type EditableListKey =
  | "issueTypes"
  | "statuses"
  | "bodyAreas"
  | "symptomCategories"
  | "triggers"
  | "treatmentResults"

export interface EditableListItem {
  value: string
  hidden?: boolean
}

export type IssueEditableLists = Record<EditableListKey, EditableListItem[]>

export const LIST_METADATA: Array<{ key: EditableListKey; label: string; description: string }> = [
  { key: "issueTypes", label: "Issue types", description: "Condition, Symptom, Injury, etc." },
  { key: "statuses", label: "Statuses", description: "Undiagnosed, Under investigation, Monitoring, etc." },
  { key: "bodyAreas", label: "Body areas", description: "Eyelids, Face, Hands, etc." },
  { key: "symptomCategories", label: "Symptom categories", description: "Pain, Skin, Vision, Fatigue, etc." },
  { key: "triggers", label: "Triggers", description: "Stress, Heat, Foods, etc." },
  { key: "treatmentResults", label: "Treatment results", description: "Helped, Partly, No change, etc." },
]

export const SYMPTOM_CATEGORY_DEFAULTS = [
  "Pain",
  "Skin / rash",
  "Vision / eyes",
  "Fatigue / energy",
  "Breathing",
  "Digestive",
  "Neurological",
  "Sleep",
  "Mood",
  "Other",
]

const LISTS_LS_PREFIX = "slh_health_issue_lists_v1_"

export function getDefaultEditableLists(): IssueEditableLists {
  return {
    issueTypes: ISSUE_TYPE_DEFAULTS.map((v) => ({ value: v })),
    statuses: ISSUE_STATUS_OPTIONS.map((v) => ({ value: v })),
    bodyAreas: BODY_AREA_DEFAULTS.map((v) => ({ value: v })),
    symptomCategories: SYMPTOM_CATEGORY_DEFAULTS.map((v) => ({ value: v })),
    triggers: DIARY_TRIGGER_DEFAULTS.map((v) => ({ value: v })),
    treatmentResults: TREATMENT_RESULT_OPTIONS.map((v) => ({ value: v })),
  }
}

export function loadEditableLists(userId?: string): IssueEditableLists {
  const defaults = getDefaultEditableLists()
  if (typeof window === "undefined") return defaults
  try {
    const raw = localStorage.getItem(`${LISTS_LS_PREFIX}${userId || "anon"}`)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<IssueEditableLists>
    const out = { ...defaults }
    for (const meta of LIST_METADATA) {
      if (Array.isArray(parsed[meta.key]) && parsed[meta.key]!.length > 0) {
        out[meta.key] = parsed[meta.key]!
          .filter((x) => x && typeof x.value === "string" && x.value.trim())
          .map((x) => ({ value: x.value.trim(), hidden: Boolean(x.hidden) }))
      }
    }
    return out
  } catch {
    return defaults
  }
}

export function saveEditableLists(lists: IssueEditableLists, userId?: string): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(`${LISTS_LS_PREFIX}${userId || "anon"}`, JSON.stringify(lists))
    window.dispatchEvent(new CustomEvent("slh-issue-lists-changed", { detail: lists }))
  } catch {
    // ignore
  }
}

export function addCustomListOption(key: EditableListKey, value: string, userId?: string): IssueEditableLists {
  const clean = value.trim()
  const lists = loadEditableLists(userId)
  if (!clean) return lists
  const exists = lists[key].some((i) => i.value.toLowerCase() === clean.toLowerCase())
  if (!exists) {
    lists[key] = [...lists[key], { value: clean, hidden: false }]
    saveEditableLists(lists, userId)
  }
  return lists
}

export function getVisibleListValues(lists: IssueEditableLists, key: EditableListKey): string[] {
  return (lists[key] || []).filter((i) => !i.hidden).map((i) => i.value)
}

// ==============================================================================
// USER STARTER TEMPLATES (health_issue_templates + localStorage cache)
// ==============================================================================

export interface UserIssueTemplate {
  id: string
  user_id?: string
  name: string
  description?: string | null
  issue_type: string
  status: string
  started_text?: string | null
  body_areas: string[]
  default_symptoms: string[]
  default_questions: string[]
  default_treatments: string[]
  default_tests: string[]
  custom_fields: IssueCustomField[]
  visible_sections?: string[] | null
  summary_skeleton?: string | null
  color: string
  icon: string
  sort_order: number
  is_hidden?: boolean
  created_at?: string
  updated_at?: string
}

const TEMPLATES_LS_PREFIX = "slh_health_issue_templates_v1_"
const HIDDEN_BUILTINS_LS_PREFIX = "slh_health_hidden_builtin_tpl_v1_"

export function loadHiddenBuiltinTemplateKeys(userId?: string): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(`${HIDDEN_BUILTINS_LS_PREFIX}${userId || "anon"}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : []
  } catch {
    return []
  }
}

export function saveHiddenBuiltinTemplateKeys(keys: string[], userId?: string): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(`${HIDDEN_BUILTINS_LS_PREFIX}${userId || "anon"}`, JSON.stringify(keys))
  } catch {
    // ignore
  }
}

export function getCachedUserTemplates(userId?: string): UserIssueTemplate[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(`${TEMPLATES_LS_PREFIX}${userId || "anon"}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function setCachedUserTemplates(list: UserIssueTemplate[], userId?: string): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(`${TEMPLATES_LS_PREFIX}${userId || "anon"}`, JSON.stringify(list))
  } catch {
    // ignore
  }
}

export function applySummarySkeleton(
  skeleton: string | null | undefined,
  vars: { since?: string; doctor?: string; areas?: string[] }
): string {
  if (!skeleton) return ""
  return skeleton
    .replace(/\{since\}/gi, vars.since || "")
    .replace(/\{doctor\}/gi, vars.doctor || "")
    .replace(/\{areas\}/gi, (vars.areas || []).join(", "))
    .trim()
}

export async function fetchUserIssueTemplates(userId?: string): Promise<UserIssueTemplate[]> {
  const cached = getCachedUserTemplates(userId)
  if (!userId || (typeof window !== "undefined" && !navigator.onLine)) return cached
  try {
    const { data, error } = await supabase
      .from("health_issue_templates")
      .select("id, user_id, name, description, issue_type, status, started_text, body_areas, default_symptoms, default_questions, default_treatments, default_tests, custom_fields, visible_sections, summary_skeleton, color, icon, sort_order, is_hidden, created_at, updated_at")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true })
    if (!error && Array.isArray(data)) {
      const normalized: UserIssueTemplate[] = data.map((row: any) => ({
        ...row,
        body_areas: Array.isArray(row.body_areas) ? row.body_areas : [],
        default_symptoms: Array.isArray(row.default_symptoms) ? row.default_symptoms : [],
        default_questions: Array.isArray(row.default_questions) ? row.default_questions : [],
        default_treatments: Array.isArray(row.default_treatments) ? row.default_treatments : [],
        default_tests: Array.isArray(row.default_tests) ? row.default_tests : [],
        custom_fields: Array.isArray(row.custom_fields) ? row.custom_fields : [],
        visible_sections: Array.isArray(row.visible_sections) ? row.visible_sections : null,
      }))
      setCachedUserTemplates(normalized, userId)
      return normalized
    }
  } catch {
    // Table may not be migrated yet — gracefully use local cache
  }
  return cached
}

export async function saveUserIssueTemplate(
  tpl: Omit<UserIssueTemplate, "id"> & { id?: string },
  userId?: string
): Promise<UserIssueTemplate> {
  const id = tpl.id || crypto.randomUUID()
  const now = new Date().toISOString()
  const complete: UserIssueTemplate = {
    ...tpl,
    id,
    user_id: userId,
    created_at: tpl.created_at || now,
    updated_at: now,
  }
  const current = getCachedUserTemplates(userId)
  const exists = current.some((t) => t.id === id)
  const next = exists ? current.map((t) => (t.id === id ? complete : t)) : [...current, complete]
  setCachedUserTemplates(next, userId)

  if (userId && (typeof window === "undefined" || navigator.onLine)) {
    try {
      await supabase.from("health_issue_templates").upsert(complete)
    } catch {
      // Keep local copy if table not migrated yet
    }
  }
  return complete
}

export async function deleteUserIssueTemplate(id: string, userId?: string): Promise<void> {
  const next = getCachedUserTemplates(userId).filter((t) => t.id !== id)
  setCachedUserTemplates(next, userId)
  if (userId && (typeof window === "undefined" || navigator.onLine)) {
    try {
      await supabase.from("health_issue_templates").delete().eq("id", id).eq("user_id", userId)
    } catch {
      // ignore
    }
  }
}

export const DETAIL_SECTION_DEFS = [
  { id: "summary", label: "Summary & Write-up" },
  { id: "custom_fields", label: "Custom fields" },
  { id: "symptoms", label: "Symptoms" },
  { id: "visits", label: "Visit log" },
  { id: "timeline", label: "Timeline" },
  { id: "diary", label: "Symptom diary" },
  { id: "treatments", label: "Treatments tried" },
  { id: "tests", label: "Tests and results" },
  { id: "specialists", label: "Specialists and referrals" },
  { id: "conditions", label: "Conditions under consideration" },
  { id: "family", label: "Family history" },
  { id: "notes", label: "Letters and notes" },
  { id: "questions", label: "Questions for doctors" },
  { id: "photos", label: "Photos" },
  { id: "documents", label: "Documents" },
] as const
