"use client"

import { supabase } from "./supabase"
import { prepareHealthAttachment } from "./image-downsize"

export type HealthIssueStatus =
  | "Undiagnosed"
  | "Under investigation"
  | "Active - treating"
  | "Monitoring"
  | "Diagnosed"
  | "Resolved"

export type HealthIssueLinkItemType =
  | "appointment"
  | "visit_summary"
  | "referral"
  | "letter"
  | "note"
  | "question"
  | "lab"
  | "medication"
  | "doctor"
  | "facility"
  | "vital"

export type HealthConditionWatchStatus =
  | "I am curious"
  | "Doctor suspects"
  | "Being tested"
  | "Ruled out"
  | "Diagnosed"

export interface HealthIssue {
  id: string
  user_id?: string
  title: string
  issue_type: string
  status: HealthIssueStatus | string
  started_on: string | null
  started_approx: boolean
  started_text: string | null
  body_areas: string[]
  severity: number
  summary: string | null
  full_writeup?: string | null
  custom_fields?: Array<{
    id: string
    label: string
    type: string
    value: string | number | boolean
    options?: string[]
    includeInPdf?: boolean
    saveToTemplate?: boolean
  }>
  visible_sections?: string[] | null
  private: boolean
  next_step: string | null
  follow_up_on: string | null
  follow_up_google_event_id?: string | null
  color: string
  icon: string
  sort_order: number
  medical_history_item_id?: string | null
  created_at?: string
  updated_at?: string
}

export interface HealthIssueEntry {
  id: string
  user_id?: string
  issue_id: string | null
  entry_type: string
  entry_date: string | null
  date_text: string | null
  data: Record<string, any>
  created_at?: string
  updated_at?: string
}

export interface HealthIssueLink {
  id: string
  user_id?: string
  issue_id: string
  item_type: HealthIssueLinkItemType
  item_id: string
  created_at?: string
}

export interface HealthConditionWatch {
  id: string
  user_id?: string
  condition_name: string
  mondo_id: string | null
  medlineplus_url: string | null
  status: HealthConditionWatchStatus | string
  issue_id: string | null
  doctor_id: string | null
  notes: string | null
  show_in_visit_mode: boolean
  created_at?: string
  updated_at?: string
}

export const ISSUE_TYPE_DEFAULTS = [
  "Condition",
  "Symptom",
  "Injury",
  "Illness",
  "Surgery / procedure",
  "Test follow-up",
  "Other",
]

export const ISSUE_STATUS_OPTIONS: HealthIssueStatus[] = [
  "Undiagnosed",
  "Under investigation",
  "Active - treating",
  "Monitoring",
  "Diagnosed",
  "Resolved",
]

export const BODY_AREA_DEFAULTS = [
  "Eyelids",
  "Face",
  "Scalp",
  "Ears",
  "Neck",
  "Chest",
  "Back",
  "Abdomen",
  "Underarms",
  "Groin",
  "Scrotum / genital area",
  "Buttocks",
  "Skin folds and creases",
  "Hands",
  "Feet",
  "Legs",
  "Knees",
  "Eyes",
  "Mouth",
  "Whole body",
]

export const SYMPTOM_FREQUENCY_OPTIONS = [
  "Constant",
  "Comes and goes",
  "Only during flares",
]

export const DIARY_TRIGGER_DEFAULTS = [
  "New soap or detergent",
  "Stress",
  "Heat or sweat",
  "Foods",
  "Alcohol",
  "Supplements",
  "New medication",
  "Other",
]

export const TREATMENT_TYPE_DEFAULTS = [
  "Prescription",
  "OTC",
  "Home remedy",
  "Lifestyle or product change",
  "Procedure",
  "Other",
]

export const TREATMENT_RESULT_OPTIONS = [
  "Helped",
  "Partly",
  "No change",
  "Worse",
  "Side effects",
]

export const TEST_TYPE_DEFAULTS = [
  "Patch test",
  "Skin biopsy",
  "Allergy testing",
  "Blood tests",
  "Autoimmune antibody tests",
  "MRI or other imaging",
  "Nerve or muscle testing",
  "Culture or swab",
  "Other",
]

export const TEST_STATUS_OPTIONS = ["Planned", "Done", "Results pending"]

export const SPECIALIST_ROLE_DEFAULTS = [
  "PCP",
  "Dermatology",
  "Allergy/Immunology",
  "Rheumatology",
  "Neurology",
  "Hepatology",
  "Gastroenterology",
  "Endocrinology",
  "Ophthalmology",
  "Urology",
  "Infectious disease",
  "Orthopedics",
  "Other",
]

export const REFERRAL_PIPELINE_OPTIONS = [
  "Needed",
  "Requested",
  "Scheduled",
  "Seen",
  "Follow-up",
]

export const CONDITION_WATCH_STATUS_OPTIONS: HealthConditionWatchStatus[] = [
  "I am curious",
  "Doctor suspects",
  "Being tested",
  "Ruled out",
  "Diagnosed",
]

export const FAMILY_RELATIVE_DEFAULTS = [
  "Mother",
  "Father",
  "Sister",
  "Brother",
  "Grandparent",
  "Aunt or uncle",
  "Child",
  "Other",
]

export const FAMILY_CONDITION_DEFAULTS = [
  "Lupus",
  "Multiple sclerosis",
  "Rheumatoid arthritis",
  "Sjogren's syndrome",
  "Thyroid disease",
  "Psoriasis",
  "Eczema",
  "Celiac disease",
  "Diabetes",
  "Liver disease",
  "Heart disease",
  "Cancer",
]

export const SUGGESTED_ISSUE_QUESTIONS = [
  "Has patch testing been done?",
  "Has a skin biopsy been considered?",
  "Which treatments are we trying, and how long before we judge them?",
  "What should I avoid?",
  "What is the next step if this does not improve?",
  "Could any of my medications or lab results be related?",
  "My mother has lupus. Should an autoimmune work-up be considered?",
]

export interface IssueStarterTemplate {
  key: string
  label: string
  issue_type: string
  status: HealthIssueStatus
  body_areas: string[]
  color: string
  icon: string
  defaultSymptoms: string[]
  defaultTests: string[]
  defaultQuestions: string[]
}

export const ISSUE_STARTER_TEMPLATES: IssueStarterTemplate[] = [
  {
    key: "blank",
    label: "Blank",
    issue_type: "Condition",
    status: "Undiagnosed",
    body_areas: [],
    color: "rose",
    icon: "activity",
    defaultSymptoms: [],
    defaultTests: [],
    defaultQuestions: [],
  },
  {
    key: "skin",
    label: "Recurring skin condition",
    issue_type: "Condition",
    status: "Undiagnosed",
    body_areas: ["Eyelids", "Skin folds and creases", "Groin", "Scrotum / genital area"],
    color: "rose",
    icon: "flame",
    defaultSymptoms: [
      "Itching",
      "Red or swollen eyelids",
      "Skin creases and folds irritation",
      "Dry or cracked skin",
    ],
    defaultTests: ["Patch test", "Skin biopsy", "Allergy testing"],
    defaultQuestions: [
      "Has patch testing been done?",
      "Has a skin biopsy been considered?",
      "What should I avoid?",
    ],
  },
  {
    key: "joint",
    label: "Joint or injury",
    issue_type: "Injury",
    status: "Active - treating",
    body_areas: ["Knees"],
    color: "amber",
    icon: "bone",
    defaultSymptoms: ["Joint pain", "Joint swelling", "Morning stiffness"],
    defaultTests: ["MRI or other imaging"],
    defaultQuestions: ["Which treatments are we trying, and how long before we judge them?"],
  },
  {
    key: "eye",
    label: "Eye symptoms",
    issue_type: "Symptom",
    status: "Under investigation",
    body_areas: ["Eyes", "Eyelids"],
    color: "cyan",
    icon: "eye",
    defaultSymptoms: ["Dry eyes", "Blurred vision", "Light sensitivity"],
    defaultTests: ["Blood tests"],
    defaultQuestions: ["What is the next step if this does not improve?"],
  },
  {
    key: "labs",
    label: "Abnormal lab results",
    issue_type: "Test follow-up",
    status: "Under investigation",
    body_areas: ["Whole body"],
    color: "blue",
    icon: "flask",
    defaultSymptoms: ["Fatigue"],
    defaultTests: ["Blood tests"],
    defaultQuestions: ["Could any of my medications or lab results be related?"],
  },
  {
    key: "neuro",
    label: "Neurological symptoms",
    issue_type: "Symptom",
    status: "Under investigation",
    body_areas: ["Whole body"],
    color: "purple",
    icon: "brain",
    defaultSymptoms: ["Numbness", "Tingling or pins and needles", "Brain fog", "Balance problems"],
    defaultTests: ["MRI or other imaging", "Nerve or muscle testing"],
    defaultQuestions: ["What is the next step if this does not improve?"],
  },
  {
    key: "autoimmune",
    label: "Possible autoimmune condition",
    issue_type: "Condition",
    status: "Under investigation",
    body_areas: ["Whole body"],
    color: "indigo",
    icon: "shield",
    defaultSymptoms: ["Fatigue", "Joint pain", "Morning stiffness", "Rash"],
    defaultTests: ["Autoimmune antibody tests", "Blood tests"],
    defaultQuestions: [
      "My mother has lupus. Should an autoimmune work-up be considered?",
      "Could any of my medications or lab results be related?",
    ],
  },
]

export const ISSUE_STATUS_STYLES: Record<string, string> = {
  Undiagnosed: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  "Under investigation": "bg-amber-500/15 text-amber-300 border-amber-500/30",
  "Active - treating": "bg-blue-500/15 text-blue-300 border-blue-500/30",
  Monitoring: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  Diagnosed: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  Resolved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
}

// ============================================================================
// SAFE DATE HELPERS (split ISO date strings — zero timezone shift)
// ============================================================================

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function formatIsoDateFriendly(iso?: string | null): string {
  if (!iso) return ""
  const clean = String(iso).trim().slice(0, 10)
  const parts = clean.split("-")
  if (parts.length !== 3) return iso
  const y = Number(parts[0])
  const m = Number(parts[1])
  const d = Number(parts[2])
  if (!y || !m || !d || m < 1 || m > 12) return iso
  return `${MONTH_SHORT[m - 1]} ${d}, ${y}`
}

export function formatIssueSince(issue: Pick<HealthIssue, "started_on" | "started_approx" | "started_text">): string {
  if (issue.started_on) {
    const parts = String(issue.started_on).slice(0, 10).split("-").map(Number)
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      const now = new Date()
      const totalMonths = (now.getFullYear() - parts[0]) * 12 + (now.getMonth() + 1 - parts[1])
      if (totalMonths >= 12) {
        const yrs = Math.floor(totalMonths / 12)
        const mos = totalMonths % 12
        const prefix = issue.started_approx ? "about " : ""
        return `Since: ${prefix}${yrs} yr${mos > 0 ? ` ${mos} mo` : ""}`
      }
      if (totalMonths >= 1) {
        const prefix = issue.started_approx ? "about " : ""
        return `Since: ${prefix}${totalMonths} mo`
      }
      return `Since: ${formatIsoDateFriendly(issue.started_on)}`
    }
  }
  if (issue.started_text && issue.started_text.trim()) {
    return `Since: ${issue.started_text.trim()}`
  }
  return "Onset not set"
}

export function getTodayIsoLocal(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

// ============================================================================
// IN-MEMORY CACHE (minimal Supabase egress; no polling)
// ============================================================================

let issuesCache: { userId: string; data: HealthIssue[] } | null = null
let allLinksCache: { userId: string; data: HealthIssueLink[] } | null = null
let familyHistoryCache: { userId: string; data: HealthIssueEntry[] } | null = null
const entriesByIssueCache = new Map<string, HealthIssueEntry[]>()
const watchByIssueCache = new Map<string, HealthConditionWatch[]>()

type IssuesListener = () => void
const issuesListeners = new Set<IssuesListener>()

export function subscribeHealthIssues(listener: IssuesListener): () => void {
  issuesListeners.add(listener)
  return () => {
    issuesListeners.delete(listener)
  }
}

function notifyIssuesChanged() {
  issuesListeners.forEach((fn) => {
    try {
      fn()
    } catch {
      // ignore
    }
  })
}

export function getCachedHealthIssues(userId?: string | null): HealthIssue[] | null {
  if (!issuesCache || (userId && issuesCache.userId !== userId)) return null
  return issuesCache.data
}

export function getCachedAllIssueLinks(userId?: string | null): HealthIssueLink[] | null {
  if (!allLinksCache || (userId && allLinksCache.userId !== userId)) return null
  return allLinksCache.data
}

export function getCachedFamilyHistory(userId?: string | null): HealthIssueEntry[] | null {
  if (!familyHistoryCache || (userId && familyHistoryCache.userId !== userId)) return null
  return familyHistoryCache.data
}

export function getCachedIssueEntries(issueId: string): HealthIssueEntry[] | null {
  return entriesByIssueCache.get(issueId) || null
}

export function getCachedConditionWatch(issueId: string): HealthConditionWatch[] | null {
  return watchByIssueCache.get(issueId) || null
}

// Light list fetch (ONE query per page session)
export async function fetchHealthIssues(userId: string, force = false): Promise<HealthIssue[]> {
  if (!force && issuesCache && issuesCache.userId === userId) {
    return issuesCache.data
  }
  const { data, error } = await supabase
    .from("health_issues")
    .select(
      "id, user_id, title, issue_type, status, started_on, started_approx, started_text, body_areas, severity, summary, full_writeup, custom_fields, visible_sections, private, next_step, follow_up_on, follow_up_google_event_id, color, icon, sort_order, medical_history_item_id, created_at, updated_at"
    )
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("updated_at", { ascending: false })

  if (error) {
    // Graceful fallback if new columns haven't been migrated yet
    const fallback = await supabase
      .from("health_issues")
      .select(
        "id, user_id, title, issue_type, status, started_on, started_approx, started_text, body_areas, severity, summary, private, next_step, follow_up_on, follow_up_google_event_id, color, icon, sort_order, medical_history_item_id, created_at, updated_at"
      )
      .eq("user_id", userId)
      .order("sort_order", { ascending: true })
      .order("updated_at", { ascending: false })
    if (fallback.error) {
      console.warn("[health-issues] fetchHealthIssues:", fallback.error.message)
      return issuesCache?.data || []
    }
    const normalizedFb = (fallback.data || []).map((r: any) => ({
      ...r,
      body_areas: Array.isArray(r.body_areas) ? r.body_areas : [],
      custom_fields: [],
      full_writeup: null,
      visible_sections: null,
    })) as HealthIssue[]
    issuesCache = { userId, data: normalizedFb }
    notifyIssuesChanged()
    return normalizedFb
  }
  const normalized = (data || []).map((r: any) => ({
    ...r,
    body_areas: Array.isArray(r.body_areas) ? r.body_areas : [],
    custom_fields: Array.isArray(r.custom_fields) ? r.custom_fields : [],
    visible_sections: Array.isArray(r.visible_sections) ? r.visible_sections : null,
  })) as HealthIssue[]
  issuesCache = { userId, data: normalized }
  notifyIssuesChanged()
  return normalized
}

export async function createHealthIssue(
  userId: string,
  payload: Omit<HealthIssue, "id" | "user_id" | "created_at" | "updated_at">
): Promise<HealthIssue> {
  let { data, error } = await supabase
    .from("health_issues")
    .insert({ ...payload, user_id: userId })
    .select()
    .single()
  if (error && /full_writeup|custom_fields|visible_sections/i.test(error.message || "")) {
    const { full_writeup: _fw, custom_fields: _cf, visible_sections: _vs, ...legacyPayload } = payload as any
    const fb = await supabase
      .from("health_issues")
      .insert({ ...legacyPayload, user_id: userId })
      .select()
      .single()
    data = fb.data
    error = fb.error
  }
  if (error) throw new Error(error.message)
  const created = {
    ...data,
    body_areas: Array.isArray(data.body_areas) ? data.body_areas : [],
    custom_fields: Array.isArray(data.custom_fields) ? data.custom_fields : payload.custom_fields || [],
    full_writeup: data.full_writeup ?? payload.full_writeup ?? null,
    visible_sections: Array.isArray(data.visible_sections) ? data.visible_sections : payload.visible_sections ?? null,
  } as HealthIssue
  if (issuesCache && issuesCache.userId === userId) {
    issuesCache = { userId, data: [created, ...issuesCache.data] }
  }
  notifyIssuesChanged()
  return created
}

export async function updateHealthIssue(
  userId: string,
  id: string,
  updates: Partial<HealthIssue>
): Promise<HealthIssue> {
  let { data, error } = await supabase
    .from("health_issues")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single()
  if (error && /full_writeup|custom_fields|visible_sections/i.test(error.message || "")) {
    const { full_writeup: _fw, custom_fields: _cf, visible_sections: _vs, ...legacyUpdates } = updates as any
    const fb = await supabase
      .from("health_issues")
      .update({ ...legacyUpdates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .select()
      .single()
    data = fb.data
    error = fb.error
  }
  if (error) throw new Error(error.message)
  const updated = {
    ...data,
    body_areas: Array.isArray(data.body_areas) ? data.body_areas : [],
    custom_fields: Array.isArray(data.custom_fields) ? data.custom_fields : updates.custom_fields || [],
    full_writeup: data.full_writeup ?? updates.full_writeup ?? null,
    visible_sections: Array.isArray(data.visible_sections) ? data.visible_sections : updates.visible_sections ?? null,
  } as HealthIssue
  if (issuesCache && issuesCache.userId === userId) {
    issuesCache = { userId, data: issuesCache.data.map((i) => (i.id === id ? updated : i)) }
  }
  notifyIssuesChanged()
  return updated
}

export async function deleteHealthIssue(userId: string, id: string): Promise<void> {
  const { error } = await supabase.from("health_issues").delete().eq("id", id).eq("user_id", userId)
  if (error) throw new Error(error.message)
  if (issuesCache && issuesCache.userId === userId) {
    issuesCache = { userId, data: issuesCache.data.filter((i) => i.id !== id) }
  }
  entriesByIssueCache.delete(id)
  watchByIssueCache.delete(id)
  if (allLinksCache && allLinksCache.userId === userId) {
    allLinksCache = { userId, data: allLinksCache.data.filter((l) => l.issue_id !== id) }
  }
  notifyIssuesChanged()
}

// ============================================================================
// LAZY-LOADED ENTRIES (per issue) + FAMILY HISTORY (shared across issues/Snapshot)
// ============================================================================

export async function fetchIssueEntries(
  userId: string,
  issueId: string,
  force = false
): Promise<HealthIssueEntry[]> {
  if (!force && entriesByIssueCache.has(issueId)) {
    return entriesByIssueCache.get(issueId)!
  }
  const { data, error } = await supabase
    .from("health_issue_entries")
    .select("id, user_id, issue_id, entry_type, entry_date, date_text, data, created_at, updated_at")
    .eq("user_id", userId)
    .eq("issue_id", issueId)
    .order("entry_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })

  if (error) {
    console.warn("[health-issues] fetchIssueEntries:", error.message)
    return entriesByIssueCache.get(issueId) || []
  }
  const rows = (data || []) as HealthIssueEntry[]
  entriesByIssueCache.set(issueId, rows)
  return rows
}

export async function fetchFamilyHistoryEntries(userId: string, force = false): Promise<HealthIssueEntry[]> {
  if (!force && familyHistoryCache && familyHistoryCache.userId === userId) {
    return familyHistoryCache.data
  }
  const { data, error } = await supabase
    .from("health_issue_entries")
    .select("id, user_id, issue_id, entry_type, entry_date, date_text, data, created_at, updated_at")
    .eq("user_id", userId)
    .eq("entry_type", "family_history")
    .order("created_at", { ascending: false })

  if (error) {
    console.warn("[health-issues] fetchFamilyHistory:", error.message)
    return familyHistoryCache?.data || []
  }
  const rows = (data || []) as HealthIssueEntry[]
  familyHistoryCache = { userId, data: rows }
  notifyIssuesChanged()
  return rows
}

export async function createIssueEntry(
  userId: string,
  payload: Omit<HealthIssueEntry, "id" | "user_id" | "created_at" | "updated_at">
): Promise<HealthIssueEntry> {
  const { data, error } = await supabase
    .from("health_issue_entries")
    .insert({ ...payload, user_id: userId })
    .select()
    .single()
  if (error) throw new Error(error.message)
  const created = data as HealthIssueEntry
  if (created.issue_id && entriesByIssueCache.has(created.issue_id)) {
    entriesByIssueCache.set(created.issue_id, [created, ...entriesByIssueCache.get(created.issue_id)!])
  }
  if (created.entry_type === "family_history" && familyHistoryCache && familyHistoryCache.userId === userId) {
    familyHistoryCache = { userId, data: [created, ...familyHistoryCache.data] }
  }
  notifyIssuesChanged()
  return created
}

export async function updateIssueEntry(
  userId: string,
  id: string,
  issueId: string | null,
  updates: Partial<HealthIssueEntry>
): Promise<HealthIssueEntry> {
  const { data, error } = await supabase
    .from("health_issue_entries")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single()
  if (error) throw new Error(error.message)
  const updated = data as HealthIssueEntry
  if (issueId && entriesByIssueCache.has(issueId)) {
    entriesByIssueCache.set(
      issueId,
      entriesByIssueCache.get(issueId)!.map((e) => (e.id === id ? updated : e))
    )
  }
  if (updated.entry_type === "family_history" && familyHistoryCache && familyHistoryCache.userId === userId) {
    familyHistoryCache = {
      userId,
      data: familyHistoryCache.data.map((e) => (e.id === id ? updated : e)),
    }
  }
  notifyIssuesChanged()
  return updated
}

export async function deleteIssueEntry(
  userId: string,
  id: string,
  issueId: string | null,
  entryType?: string
): Promise<void> {
  const { error } = await supabase.from("health_issue_entries").delete().eq("id", id).eq("user_id", userId)
  if (error) throw new Error(error.message)
  if (issueId && entriesByIssueCache.has(issueId)) {
    entriesByIssueCache.set(
      issueId,
      entriesByIssueCache.get(issueId)!.filter((e) => e.id !== id)
    )
  }
  if (entryType === "family_history" && familyHistoryCache && familyHistoryCache.userId === userId) {
    familyHistoryCache = { userId, data: familyHistoryCache.data.filter((e) => e.id !== id) }
  }
  notifyIssuesChanged()
}

// ============================================================================
// LINKS (one lightweight query for all user links, cached in memory)
// ============================================================================

export async function fetchAllIssueLinks(userId: string, force = false): Promise<HealthIssueLink[]> {
  if (!force && allLinksCache && allLinksCache.userId === userId) {
    return allLinksCache.data
  }
  const { data, error } = await supabase
    .from("health_issue_links")
    .select("id, user_id, issue_id, item_type, item_id, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) {
    console.warn("[health-issues] fetchAllIssueLinks:", error.message)
    return allLinksCache?.data || []
  }
  const rows = (data || []) as HealthIssueLink[]
  allLinksCache = { userId, data: rows }
  notifyIssuesChanged()
  return rows
}

export async function linkItemToIssue(
  userId: string,
  issueId: string,
  itemType: HealthIssueLinkItemType,
  itemId: string
): Promise<HealthIssueLink | null> {
  const existing = allLinksCache?.data.find(
    (l) => l.issue_id === issueId && l.item_type === itemType && l.item_id === itemId
  )
  if (existing) return existing

  const { data, error } = await supabase
    .from("health_issue_links")
    .upsert(
      { user_id: userId, issue_id: issueId, item_type: itemType, item_id: itemId },
      { onConflict: "issue_id,item_type,item_id" }
    )
    .select()
    .single()
  if (error) {
    console.warn("[health-issues] linkItemToIssue:", error.message)
    return null
  }
  const created = data as HealthIssueLink
  if (allLinksCache && allLinksCache.userId === userId) {
    const has = allLinksCache.data.some((l) => l.id === created.id)
    if (!has) allLinksCache = { userId, data: [created, ...allLinksCache.data] }
  }
  notifyIssuesChanged()
  return created
}

export async function unlinkItemFromIssue(
  userId: string,
  issueId: string,
  itemType: HealthIssueLinkItemType,
  itemId: string
): Promise<void> {
  await supabase
    .from("health_issue_links")
    .delete()
    .eq("user_id", userId)
    .eq("issue_id", issueId)
    .eq("item_type", itemType)
    .eq("item_id", itemId)

  if (allLinksCache && allLinksCache.userId === userId) {
    allLinksCache = {
      userId,
      data: allLinksCache.data.filter(
        (l) => !(l.issue_id === issueId && l.item_type === itemType && l.item_id === itemId)
      ),
    }
  }
  notifyIssuesChanged()
}

export async function syncItemIssueLinks(
  userId: string,
  itemType: HealthIssueLinkItemType,
  itemId: string,
  targetIssueIds: string[]
): Promise<void> {
  const currentLinks = await fetchAllIssueLinks(userId)
  const existingForItem = currentLinks.filter((l) => l.item_type === itemType && l.item_id === itemId)
  const existingIds = new Set(existingForItem.map((l) => l.issue_id))
  const targetSet = new Set(targetIssueIds)

  for (const id of targetIssueIds) {
    if (!existingIds.has(id)) {
      await linkItemToIssue(userId, id, itemType, itemId)
    }
  }
  for (const link of existingForItem) {
    if (!targetSet.has(link.issue_id)) {
      await unlinkItemFromIssue(userId, link.issue_id, itemType, itemId)
    }
  }
}

export async function cleanupOrphanedLinks(userId: string, orphanIds: string[]): Promise<void> {
  if (orphanIds.length === 0) return
  await supabase.from("health_issue_links").delete().eq("user_id", userId).in("id", orphanIds)
  if (allLinksCache && allLinksCache.userId === userId) {
    const drop = new Set(orphanIds)
    allLinksCache = { userId, data: allLinksCache.data.filter((l) => !drop.has(l.id)) }
  }
}

// ============================================================================
// CONDITIONS UNDER CONSIDERATION (health_condition_watch)
// ============================================================================

let allConditionWatchCache: { userId: string; data: HealthConditionWatch[] } | null = null

export function getCachedAllConditionWatch(userId?: string | null): HealthConditionWatch[] | null {
  if (!allConditionWatchCache || (userId && allConditionWatchCache.userId !== userId)) return null
  return allConditionWatchCache.data
}

export async function fetchAllConditionWatch(
  userId: string,
  force = false
): Promise<HealthConditionWatch[]> {
  if (!force && allConditionWatchCache && allConditionWatchCache.userId === userId) {
    return allConditionWatchCache.data
  }
  const { data, error } = await supabase
    .from("health_condition_watch")
    .select(
      "id, user_id, condition_name, mondo_id, medlineplus_url, status, issue_id, doctor_id, notes, show_in_visit_mode, created_at, updated_at"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) {
    console.warn("[health-issues] fetchAllConditionWatch:", error.message)
    return allConditionWatchCache?.data || []
  }
  const rows = (data || []) as HealthConditionWatch[]
  allConditionWatchCache = { userId, data: rows }
  return rows
}

export async function fetchConditionWatchForIssue(
  userId: string,
  issueId: string,
  force = false
): Promise<HealthConditionWatch[]> {
  if (!force && watchByIssueCache.has(issueId)) {
    return watchByIssueCache.get(issueId)!
  }
  const { data, error } = await supabase
    .from("health_condition_watch")
    .select(
      "id, user_id, condition_name, mondo_id, medlineplus_url, status, issue_id, doctor_id, notes, show_in_visit_mode, created_at, updated_at"
    )
    .eq("user_id", userId)
    .eq("issue_id", issueId)
    .order("created_at", { ascending: false })

  if (error) {
    console.warn("[health-issues] fetchConditionWatch:", error.message)
    return watchByIssueCache.get(issueId) || []
  }
  const rows = (data || []) as HealthConditionWatch[]
  watchByIssueCache.set(issueId, rows)
  return rows
}

export async function createConditionWatch(
  userId: string,
  payload: Omit<HealthConditionWatch, "id" | "user_id" | "created_at" | "updated_at">
): Promise<HealthConditionWatch> {
  const { data, error } = await supabase
    .from("health_condition_watch")
    .insert({ ...payload, user_id: userId })
    .select()
    .single()
  if (error) throw new Error(error.message)
  const created = data as HealthConditionWatch
  if (created.issue_id && watchByIssueCache.has(created.issue_id)) {
    watchByIssueCache.set(created.issue_id, [created, ...watchByIssueCache.get(created.issue_id)!])
  }
  if (allConditionWatchCache && allConditionWatchCache.userId === userId) {
    allConditionWatchCache = { userId, data: [created, ...allConditionWatchCache.data] }
  }
  notifyIssuesChanged()
  return created
}

export async function updateConditionWatch(
  userId: string,
  id: string,
  issueId: string | null,
  updates: Partial<HealthConditionWatch>
): Promise<HealthConditionWatch> {
  const { data, error } = await supabase
    .from("health_condition_watch")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single()
  if (error) throw new Error(error.message)
  const updated = data as HealthConditionWatch
  if (issueId && watchByIssueCache.has(issueId)) {
    watchByIssueCache.set(
      issueId,
      watchByIssueCache.get(issueId)!.map((c) => (c.id === id ? updated : c))
    )
  }
  if (allConditionWatchCache && allConditionWatchCache.userId === userId) {
    allConditionWatchCache = {
      userId,
      data: allConditionWatchCache.data.map((c) => (c.id === id ? updated : c)),
    }
  }
  notifyIssuesChanged()
  return updated
}

export async function deleteConditionWatch(
  userId: string,
  id: string,
  issueId: string | null
): Promise<void> {
  const { error } = await supabase.from("health_condition_watch").delete().eq("id", id).eq("user_id", userId)
  if (error) throw new Error(error.message)
  if (issueId && watchByIssueCache.has(issueId)) {
    watchByIssueCache.set(
      issueId,
      watchByIssueCache.get(issueId)!.filter((c) => c.id !== id)
    )
  }
  if (allConditionWatchCache && allConditionWatchCache.userId === userId) {
    allConditionWatchCache = {
      userId,
      data: allConditionWatchCache.data.filter((c) => c.id !== id),
    }
  }
  notifyIssuesChanged()
}

// ============================================================================
// HPO SYMPTOM SEARCH (server proxy + 30-day localStorage cache)
// ============================================================================

const HPO_CACHE_KEY = "slh_hpo_search_cache_v1"
const HPO_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

export interface HpoSearchResult {
  hpo_id: string
  name: string
}

export async function searchHpoSymptoms(query: string): Promise<HpoSearchResult[]> {
  const clean = query.trim().toLowerCase()
  if (clean.length < 2) return []

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(HPO_CACHE_KEY)
      if (raw) {
        const cache = JSON.parse(raw) as Record<string, { ts: number; items: HpoSearchResult[] }>
        const hit = cache[clean]
        if (hit && Date.now() - hit.ts < HPO_CACHE_TTL_MS) {
          return hit.items
        }
      }
    } catch {
      // ignore cache errors
    }
  }

  try {
    const res = await fetch(`/api/hpo/search?q=${encodeURIComponent(clean)}`)
    if (!res.ok) return []
    const json = await res.json()
    const items: HpoSearchResult[] = Array.isArray(json?.items) ? json.items : []

    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(HPO_CACHE_KEY)
        const cache: Record<string, { ts: number; items: HpoSearchResult[] }> = raw ? JSON.parse(raw) : {}
        cache[clean] = { ts: Date.now(), items }
        // Keep cache bounded to 100 queries
        const keys = Object.keys(cache)
        if (keys.length > 100) {
          keys
            .sort((a, b) => cache[a].ts - cache[b].ts)
            .slice(0, keys.length - 100)
            .forEach((k) => delete cache[k])
        }
        localStorage.setItem(HPO_CACHE_KEY, JSON.stringify(cache))
      } catch {
        // ignore quota errors
      }
    }
    return items
  } catch {
    return []
  }
}

// ============================================================================
// PRIVATE PHOTO / DOCUMENT UPLOAD & LAZY SIGNED URLS (health-attachments bucket)
// ============================================================================

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>()

export async function uploadIssuePrivateFile(
  userId: string,
  issueId: string,
  file: File,
  kind: "photo" | "document"
): Promise<{ path: string; name: string; size: number; mime: string }> {
  let uploadBlob: File | Blob = file
  let uploadName = file.name
  let uploadMime = file.type || "application/octet-stream"

  if (kind === "photo" && file.type.startsWith("image/")) {
    try {
      const prepared = await prepareHealthAttachment(file)
      if (prepared?.file) {
        uploadBlob = prepared.file
        uploadName = prepared.file.name || file.name
        uploadMime = prepared.file.type || "image/jpeg"
      }
    } catch {
      // fallback to original if compression fails
    }
  }

  const safeName = uploadName.replace(/[^a-zA-Z0-9._-]/g, "_")
  const path = `${userId}/health-issues/${issueId}/${kind}s/${Date.now()}-${safeName}`

  const { error } = await supabase.storage.from("health-attachments").upload(path, uploadBlob, {
    contentType: uploadMime,
    upsert: false,
  })
  if (error) throw new Error(error.message)

  return {
    path,
    name: uploadName,
    size: uploadBlob.size,
    mime: uploadMime,
  }
}

export async function getIssueFileSignedUrl(path: string): Promise<string | null> {
  if (!path) return null
  const hit = signedUrlCache.get(path)
  if (hit && Date.now() < hit.expiresAt) return hit.url

  const { data, error } = await supabase.storage.from("health-attachments").createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) return null
  signedUrlCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + 50 * 60 * 1000 })
  return data.signedUrl
}
