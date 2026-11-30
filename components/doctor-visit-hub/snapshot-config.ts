"use client"

import { HEALTH_LABELS } from "@/lib/health-labels"

export type SnapshotBuiltInId =
  | "active_issues"
  | "family_history"
  | "conditions_watch"
  | "recent_visits"
  | "allergies"
  | "conditions"
  | "insurance"
  | "emergency"
  | "medications"
  | "doctors"
  | "facilities"
  | "appointments"
  | "vitals"
  | "labs"
  | "letters"
  | "referrals"
  | "questions"

export type SnapshotCustomFormat = "free-text" | "checklist" | "label-value" | "dated-list"
export type SnapshotSortMode = "custom" | "az" | "content-first"

export type SnapshotIconKey =
  | "alert"
  | "heart"
  | "shield"
  | "phone"
  | "pill"
  | "stethoscope"
  | "building"
  | "calendar"
  | "activity"
  | "flask"
  | "mail"
  | "share"
  | "help"
  | "droplet"
  | "file"
  | "syringe"
  | "cpu"
  | "users"
  | "clipboard"
  | "utensils"
  | "accessibility"
  | "sparkles"

export type SnapshotColorKey =
  | "rose"
  | "amber"
  | "teal"
  | "blue"
  | "purple"
  | "emerald"
  | "cyan"
  | "indigo"
  | "slate"

export interface SnapshotLayoutItem {
  id: string
  kind: "builtin" | "custom"
  title: string
  visible: boolean
  showInVisitMode: boolean
  icon: SnapshotIconKey
  color: SnapshotColorKey
}

export interface SnapshotAllergyItem {
  id: string
  name: string
  reaction: string
  severity: string
}

export interface SnapshotConditionItem {
  id: string
  name: string
  since: string
  notes: string
}

export interface SnapshotInsuranceItem {
  id: string
  provider: string
  memberId: string
  notes: string
}

export interface SnapshotEmergencyItem {
  id: string
  name: string
  phone: string
  relation: string
}

export interface SnapshotProfileLists {
  allergies?: SnapshotAllergyItem[]
  conditions?: SnapshotConditionItem[]
  insurance?: SnapshotInsuranceItem[]
  emergency?: SnapshotEmergencyItem[]
}

export interface SnapshotLayoutConfig {
  sections: SnapshotLayoutItem[]
  sortMode: SnapshotSortMode
  profileLists?: SnapshotProfileLists
}

export interface SnapshotChecklistRow {
  id: string
  text: string
  checked: boolean
}

export interface SnapshotLabelValueRow {
  id: string
  label: string
  value: string
}

export interface SnapshotDatedRow {
  id: string
  date: string
  text: string
}

export interface SnapshotCustomSection {
  id: string
  title: string
  format: SnapshotCustomFormat
  icon: SnapshotIconKey
  color: SnapshotColorKey
  text?: string
  checklist?: SnapshotChecklistRow[]
  rows?: SnapshotLabelValueRow[]
  datedItems?: SnapshotDatedRow[]
}

export interface BuiltInSectionMeta {
  id: SnapshotBuiltInId
  title: string
  category: "profile" | "data"
  icon: SnapshotIconKey
  color: SnapshotColorKey
  tabTarget?: string
  tabLabel?: string
  defaultShowInVisitMode?: boolean
}

export const BUILTIN_SNAPSHOT_SECTIONS: BuiltInSectionMeta[] = [
  { id: "active_issues", title: HEALTH_LABELS.SNAPSHOT_ACTIVE_ISSUES, category: "data", icon: "activity", color: "rose", tabTarget: "issues", tabLabel: HEALTH_LABELS.HEALTH_ISSUES },
  { id: "family_history", title: HEALTH_LABELS.SNAPSHOT_FAMILY_HISTORY, category: "data", icon: "users", color: "teal", tabTarget: "issues", tabLabel: HEALTH_LABELS.HEALTH_ISSUES },
  { id: "conditions_watch", title: HEALTH_LABELS.SNAPSHOT_CONDITIONS_WATCH, category: "data", icon: "sparkles", color: "indigo", tabTarget: "conditions", tabLabel: HEALTH_LABELS.CONDITION_EXPLORER_TAB, defaultShowInVisitMode: false },
  { id: "recent_visits", title: "Recent visits", category: "data", icon: "calendar", color: "slate", tabTarget: "appointments", tabLabel: "Appointments", defaultShowInVisitMode: false },
  { id: "allergies", title: "Allergies", category: "profile", icon: "alert", color: "rose" },
  { id: "conditions", title: "Conditions", category: "profile", icon: "heart", color: "amber" },
  { id: "insurance", title: "Insurance provider / ID", category: "profile", icon: "shield", color: "teal" },
  { id: "emergency", title: "Emergency contact", category: "profile", icon: "phone", color: "blue" },
  { id: "medications", title: "Current medications", category: "data", icon: "pill", color: "purple", tabTarget: "meds", tabLabel: "Meds" },
  { id: "doctors", title: "My doctors", category: "data", icon: "stethoscope", color: "blue", tabTarget: "doctors", tabLabel: "My Doctors" },
  { id: "facilities", title: "My facilities", category: "data", icon: "building", color: "teal", tabTarget: "doctors", tabLabel: "My Doctors" },
  { id: "appointments", title: "Upcoming appointments", category: "data", icon: "calendar", color: "indigo", tabTarget: "appointments", tabLabel: "Appointments" },
  { id: "vitals", title: "Latest vitals", category: "data", icon: "activity", color: "rose", tabTarget: "vitals", tabLabel: "Vitals" },
  { id: "labs", title: "Lab results", category: "data", icon: "flask", color: "cyan", tabTarget: "labs", tabLabel: "Lab Results" },
  { id: "letters", title: "Open letters", category: "data", icon: "mail", color: "amber", tabTarget: "visit-letters", tabLabel: "Letters" },
  { id: "referrals", title: "Open referrals", category: "data", icon: "share", color: "emerald", tabTarget: "visit-referrals", tabLabel: "Referrals" },
  { id: "questions", title: "Open questions", category: "data", icon: "help", color: "purple", tabTarget: "visit-questions", tabLabel: "Questions" },
]

export const BUILTIN_SECTION_MAP: Record<string, BuiltInSectionMeta> = Object.fromEntries(
  BUILTIN_SNAPSHOT_SECTIONS.map((s) => [s.id, s])
)

export interface ReadyMadeSectionPreset {
  key: string
  title: string
  format: SnapshotCustomFormat
  icon: SnapshotIconKey
  color: SnapshotColorKey
  sampleLabel?: string
}

export const READY_MADE_SECTION_PRESETS: ReadyMadeSectionPreset[] = [
  { key: "blood-type", title: "Blood type", format: "label-value", icon: "droplet", color: "rose", sampleLabel: "Blood Type" },
  { key: "surgeries", title: "Surgeries & procedures", format: "dated-list", icon: "file", color: "amber" },
  { key: "vaccines", title: "Vaccines", format: "dated-list", icon: "syringe", color: "emerald" },
  { key: "implants", title: "Implants / devices", format: "label-value", icon: "cpu", color: "cyan", sampleLabel: "Device / Model" },
  { key: "family-history", title: "Family history", format: "label-value", icon: "users", color: "indigo", sampleLabel: "Relation" },
  { key: "pharmacy", title: "Preferred pharmacy", format: "label-value", icon: "pill", color: "purple", sampleLabel: "Pharmacy" },
  { key: "hospital", title: "Preferred hospital", format: "label-value", icon: "building", color: "teal", sampleLabel: "Hospital" },
  { key: "proxy", title: "Health care proxy / advance directive", format: "label-value", icon: "shield", color: "blue", sampleLabel: "Proxy Name" },
  { key: "primary-diagnoses", title: "Primary diagnoses", format: "dated-list", icon: "clipboard", color: "rose" },
  { key: "diet", title: "Diet / restrictions", format: "checklist", icon: "utensils", color: "amber" },
  { key: "mobility", title: "Mobility / aids", format: "checklist", icon: "accessibility", color: "cyan" },
  { key: "special-instructions", title: "Special instructions", format: "free-text", icon: "sparkles", color: "slate" },
]

export const SNAPSHOT_COLOR_PALETTE: Array<{ key: SnapshotColorKey; label: string; dot: string; badge: string; border: string }> = [
  { key: "rose", label: "Rose", dot: "bg-rose-400", badge: "bg-rose-500/15 text-rose-300 border-rose-500/30", border: "border-rose-500/25" },
  { key: "amber", label: "Amber", dot: "bg-amber-400", badge: "bg-amber-500/15 text-amber-300 border-amber-500/30", border: "border-amber-500/25" },
  { key: "teal", label: "Teal", dot: "bg-teal-400", badge: "bg-teal-500/15 text-teal-300 border-teal-500/30", border: "border-teal-500/25" },
  { key: "blue", label: "Blue", dot: "bg-blue-400", badge: "bg-blue-500/15 text-blue-300 border-blue-500/30", border: "border-blue-500/25" },
  { key: "purple", label: "Purple", dot: "bg-purple-400", badge: "bg-purple-500/15 text-purple-300 border-purple-500/30", border: "border-purple-500/25" },
  { key: "emerald", label: "Emerald", dot: "bg-emerald-400", badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", border: "border-emerald-500/25" },
  { key: "cyan", label: "Cyan", dot: "bg-cyan-400", badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", border: "border-cyan-500/25" },
  { key: "indigo", label: "Indigo", dot: "bg-indigo-400", badge: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", border: "border-indigo-500/25" },
  { key: "slate", label: "Slate", dot: "bg-slate-400", badge: "bg-slate-500/15 text-slate-300 border-slate-500/30", border: "border-slate-700" },
]

export const SNAPSHOT_COLOR_MAP = Object.fromEntries(
  SNAPSHOT_COLOR_PALETTE.map((c) => [c.key, c])
) as Record<SnapshotColorKey, (typeof SNAPSHOT_COLOR_PALETTE)[number]>

export const ALLERGY_SEVERITY_DEFAULTS = ["Mild", "Moderate", "Severe", "Life-threatening / Anaphylaxis", "Intolerance"]
export const EMERGENCY_RELATION_DEFAULTS = ["Spouse", "Partner", "Parent", "Child", "Sibling", "Friend", "Caregiver", "Health Care Proxy", "Other"]

export function createDefaultSnapshotLayout(): SnapshotLayoutConfig {
  return {
    sortMode: "custom",
    sections: BUILTIN_SNAPSHOT_SECTIONS.map((s) => ({
      id: s.id,
      kind: "builtin",
      title: s.title,
      visible: true,
      showInVisitMode: s.defaultShowInVisitMode !== false,
      icon: s.icon,
      color: s.color,
    })),
  }
}

export function normalizeSnapshotLayout(
  raw: SnapshotLayoutConfig | null | undefined,
  customSections: SnapshotCustomSection[] = []
): SnapshotLayoutConfig {
  const defaultLayout = createDefaultSnapshotLayout()
  if (!raw || !Array.isArray(raw.sections) || raw.sections.length === 0) {
    const customItems: SnapshotLayoutItem[] = customSections.map((c) => ({
      id: c.id,
      kind: "custom",
      title: c.title,
      visible: true,
      showInVisitMode: true,
      icon: c.icon || "file",
      color: c.color || "slate",
    }))
    return {
      ...defaultLayout,
      sections: [...defaultLayout.sections, ...customItems],
    }
  }

  const customById = new Map(customSections.map((c) => [c.id, c]))
  const seen = new Set<string>()
  const merged: SnapshotLayoutItem[] = []

  for (const item of raw.sections) {
    if (!item?.id || seen.has(item.id)) continue
    if (item.kind === "builtin") {
      const meta = BUILTIN_SECTION_MAP[item.id]
      if (!meta) continue
      seen.add(item.id)
      merged.push({
        id: item.id,
        kind: "builtin",
        title: item.title || meta.title,
        visible: item.visible !== false,
        showInVisitMode: item.showInVisitMode !== false,
        icon: item.icon || meta.icon,
        color: item.color || meta.color,
      })
    } else {
      const custom = customById.get(item.id)
      if (!custom) continue
      seen.add(item.id)
      merged.push({
        id: custom.id,
        kind: "custom",
        title: custom.title || item.title || "Custom Section",
        visible: item.visible !== false,
        showInVisitMode: item.showInVisitMode !== false,
        icon: custom.icon || item.icon || "file",
        color: custom.color || item.color || "slate",
      })
    }
  }

  // Append any newly added built-ins not yet in saved layout
  for (const b of BUILTIN_SNAPSHOT_SECTIONS) {
    if (!seen.has(b.id)) {
      seen.add(b.id)
      merged.push({
        id: b.id,
        kind: "builtin",
        title: b.title,
        visible: true,
        showInVisitMode: b.defaultShowInVisitMode !== false,
        icon: b.icon,
        color: b.color,
      })
    }
  }

  // Append any custom sections not yet in layout
  for (const c of customSections) {
    if (!seen.has(c.id)) {
      seen.add(c.id)
      merged.push({
        id: c.id,
        kind: "custom",
        title: c.title,
        visible: true,
        showInVisitMode: true,
        icon: c.icon || "file",
        color: c.color || "slate",
      })
    }
  }

  return {
    sortMode: raw.sortMode || "custom",
    sections: merged,
    profileLists: raw.profileLists,
  }
}

export function uid(prefix = "id"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

// Parse legacy plain-text profile fields into structured multi-item lists
export function getAllergyItems(
  profileText?: string,
  structured?: SnapshotAllergyItem[]
): SnapshotAllergyItem[] {
  if (Array.isArray(structured)) return structured
  const raw = (profileText || "").trim()
  if (!raw || /^none(\s+(listed|reported|known))?$/i.test(raw)) return []
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name, idx) => ({ id: `alg-${idx}`, name, reaction: "", severity: "" }))
}

export function serializeAllergyItems(items: SnapshotAllergyItem[]): string {
  const clean = items.filter((i) => i.name.trim())
  if (clean.length === 0) return "None listed"
  return clean
    .map((i) => {
      const extras = [i.reaction.trim(), i.severity.trim()].filter(Boolean).join(" — ")
      return extras ? `${i.name.trim()} (${extras})` : i.name.trim()
    })
    .join(", ")
}

export function getConditionItems(
  profileText?: string,
  structured?: SnapshotConditionItem[]
): SnapshotConditionItem[] {
  if (Array.isArray(structured)) return structured
  const raw = (profileText || "").trim()
  if (!raw || /^none(\s+(listed|reported|known))?$/i.test(raw)) return []
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name, idx) => ({ id: `cond-${idx}`, name, since: "", notes: "" }))
}

export function serializeConditionItems(items: SnapshotConditionItem[]): string {
  const clean = items.filter((i) => i.name.trim())
  if (clean.length === 0) return "None listed"
  return clean
    .map((i) => {
      const extras = [i.since ? `since ${i.since}` : "", i.notes.trim()].filter(Boolean).join(" • ")
      return extras ? `${i.name.trim()} (${extras})` : i.name.trim()
    })
    .join(", ")
}

export function getInsuranceItems(
  provider?: string,
  memberId?: string,
  structured?: SnapshotInsuranceItem[]
): SnapshotInsuranceItem[] {
  if (Array.isArray(structured)) return structured
  if (!provider?.trim() && !memberId?.trim()) return []
  return [{ id: "ins-0", provider: (provider || "").trim(), memberId: (memberId || "").trim(), notes: "" }]
}

export function getEmergencyItems(
  name?: string,
  phone?: string,
  relation?: string,
  structured?: SnapshotEmergencyItem[]
): SnapshotEmergencyItem[] {
  if (Array.isArray(structured)) return structured
  if (!name?.trim() && !phone?.trim()) return []
  return [
    {
      id: "emg-0",
      name: (name || "").trim(),
      phone: (phone || "").trim(),
      relation: (relation || "").trim(),
    },
  ]
}
