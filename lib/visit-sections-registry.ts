// Single authoritative registry for ALL Doctor Visit Hub & Visit Mode sections,
// plus pure helpers for per-device section visibility/reordering, visit scope filtering,
// and Visit Medication List formatting. Zero React/Supabase imports.

export type UnifiedVisitSectionId =
  | "nextAppt"
  | "questions"
  | "meds"
  | "issues"
  | "snapshot"
  | "notes"
  | "letters"
  | "referrals"
  | "summary"
  | "visits"
  | "labsVitals"
  | "correspondence"
  | "bringWithMe"

export interface UnifiedVisitSectionDef {
  id: UnifiedVisitSectionId
  label: string
  shortLabel: string
  description: string
}

export const UNIFIED_VISIT_SECTIONS: UnifiedVisitSectionDef[] = [
  { id: "nextAppt", label: "Next appointment", shortLabel: "Next Appt", description: "Upcoming visit date, doctor, facility, and reason." },
  { id: "questions", label: "Questions", shortLabel: "Questions", description: "Checklist of questions to ask during this visit." },
  { id: "meds", label: "My meds list", shortLabel: "Meds", description: "Current medications, visit med list, interactions, and Show Doctor views." },
  { id: "issues", label: "Health issues and what changed", shortLabel: "Issues & Changes", description: "Active health issues plus what changed since your last visit." },
  { id: "snapshot", label: "Snapshot", shortLabel: "Snapshot", description: "Allergies, conditions, and insurance overview." },
  { id: "notes", label: "My Notes", shortLabel: "My Notes", description: "Notes you wrote to bring or share with your doctor." },
  { id: "letters", label: "Letters from Doctors", shortLabel: "Letters", description: "Letters, records, and reports received from doctors." },
  { id: "referrals", label: "Referrals", shortLabel: "Referrals", description: "Specialist referrals and authorizations." },
  { id: "summary", label: "Visit Summary", shortLabel: "Visit Summary", description: "After-visit summaries, plans, and follow-ups." },
  { id: "visits", label: "Appointments", shortLabel: "Appointments", description: "Past visits and scheduled appointments." },
  { id: "labsVitals", label: "Labs and vitals", shortLabel: "Labs & Vitals", description: "Latest lab results and vital sign readings." },
  { id: "correspondence", label: "Recent contact", shortLabel: "Recent Contact", description: "Recent calls, portal messages, and open follow-ups." },
  { id: "bringWithMe", label: "Bring with me", shortLabel: "Bring With Me", description: "Visit snapshot printouts, referrals, and documents to bring." },
]

export const ALL_UNIFIED_VISIT_SECTION_IDS: UnifiedVisitSectionId[] = UNIFIED_VISIT_SECTIONS.map((s) => s.id)

export type VisitScopeMode = "this_visit" | "this_doctor" | "everything"

export interface VisitSectionLayout {
  order: UnifiedVisitSectionId[]
  hidden: UnifiedVisitSectionId[]
}

export const VISIT_LAYOUT_LS_PREFIX = "slh_visit_section_layout_v1_"
export const VISIT_LAST_VIEW_LS_KEY = "slh_last_visit_hub_view_v1"
export const VISIT_LAST_SELECTION_LS_KEY = "slh_last_visit_selection_v1"
export const LAST_VISIT_MED_LIST_LS_KEY = "slh_last_visit_med_list_v1"

export function getDefaultVisitSectionLayout(): VisitSectionLayout {
  return {
    order: [...ALL_UNIFIED_VISIT_SECTION_IDS],
    hidden: [],
  }
}

export function normalizeVisitSectionLayout(raw?: Partial<VisitSectionLayout> | null): VisitSectionLayout {
  const validSet = new Set<string>(ALL_UNIFIED_VISIT_SECTION_IDS)
  const rawOrder = Array.isArray(raw?.order) ? raw!.order.filter((id) => validSet.has(id)) : []
  const seen = new Set<string>(rawOrder)
  const order: UnifiedVisitSectionId[] = [...(rawOrder as UnifiedVisitSectionId[])]
  for (const id of ALL_UNIFIED_VISIT_SECTION_IDS) {
    if (!seen.has(id)) order.push(id)
  }
  const hidden = Array.isArray(raw?.hidden)
    ? (raw!.hidden.filter((id) => validSet.has(id)) as UnifiedVisitSectionId[])
    : []
  return { order, hidden }
}

export function loadVisitSectionLayout(viewKey: "visit_mode" | "classic"): VisitSectionLayout {
  if (typeof window === "undefined") return getDefaultVisitSectionLayout()
  try {
    const raw = JSON.parse(localStorage.getItem(VISIT_LAYOUT_LS_PREFIX + viewKey) || "null")
    return normalizeVisitSectionLayout(raw)
  } catch {
    return getDefaultVisitSectionLayout()
  }
}

export function saveVisitSectionLayout(viewKey: "visit_mode" | "classic", layout: VisitSectionLayout): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(VISIT_LAYOUT_LS_PREFIX + viewKey, JSON.stringify(normalizeVisitSectionLayout(layout)))
  } catch {}
}

export function reorderVisitSection(
  order: UnifiedVisitSectionId[],
  id: UnifiedVisitSectionId,
  direction: "up" | "down"
): UnifiedVisitSectionId[] {
  const idx = order.indexOf(id)
  if (idx === -1) return order
  const target = direction === "up" ? idx - 1 : idx + 1
  if (target < 0 || target >= order.length) return order
  const next = [...order]
  const [moved] = next.splice(idx, 1)
  next.splice(target, 0, moved)
  return next
}

// ---------- Visit Scope Filtering ----------

export function matchesVisitScope(
  item: {
    visit_id?: string | null
    appointment_id?: string | null
    doctor_id?: string | null
    doctor_name?: string | null
    provider_name?: string | null
    status?: string | null
    answered?: boolean | null
  },
  scope: VisitScopeMode,
  ctx: {
    visitId?: string | null
    doctorId?: string | null
    doctorName?: string | null
  }
): boolean {
  if (scope === "everything") return true
  const docName = (ctx.doctorName || "").trim().toLowerCase()
  const docId = (ctx.doctorId || "").trim()
  const visitId = (ctx.visitId || "").trim()

  const itemDocId = String(item.doctor_id || "").trim()
  const itemDocName = String(item.doctor_name || item.provider_name || "").trim().toLowerCase()
  const itemVisitId = String(item.visit_id || item.appointment_id || "").trim()

  const matchesDoctor =
    (Boolean(docId) && Boolean(itemDocId) && itemDocId === docId) ||
    (Boolean(docName) && Boolean(itemDocName) && (itemDocName.includes(docName) || docName.includes(itemDocName)))

  if (scope === "this_doctor") {
    return matchesDoctor || (!itemDocId && !itemDocName)
  }

  // scope === "this_visit": linked to this appointment, OR open item for this doctor
  if (visitId && itemVisitId && itemVisitId === visitId) return true
  const isOpen = item.answered === false || /^(open|pending|active|scheduled|follow.?up)$/i.test(String(item.status || "open"))
  if (matchesDoctor && isOpen) return true
  if (!itemVisitId && !itemDocId && !itemDocName && isOpen) return true
  return false
}

// ---------- Visit Medication List Types & Helpers (Part 1) ----------

export interface VisitMedSelection {
  medId: string
  included: boolean
  takingNow: boolean
  howTakenNow: string
  name: string
  strength: string
  prescriber: string
  startDate: string
  lastTaken: string
  pillColor?: string
  pillShape?: string
}

export interface VisitCustomMedItem {
  id: string
  name: string
  dose: string
  howUsed: string
  reason: string
  takingNow: boolean
  savedToMeds?: boolean
}

export interface VisitMedListData {
  allergies: string
  includeInteractions: boolean
  selections: Record<string, VisitMedSelection>
  customItems: VisitCustomMedItem[]
  updatedAt: string
}

export function computeMedLastTaken(medRecord: any): string {
  const m = medRecord?.item_metadata || {}
  if (m.last_taken) return String(m.last_taken).slice(0, 10)
  const logs = Array.isArray(m.dose_logs) ? m.dose_logs : Array.isArray(m.taken_logs) ? m.taken_logs : []
  if (logs.length > 0) {
    const taken = logs
      .filter((l: any) => !l?.status || String(l.status).toLowerCase() === "taken")
      .map((l: any) => String(l?.taken_at || l?.timestamp || l?.date || ""))
      .filter(Boolean)
      .sort()
    if (taken.length > 0) return taken[taken.length - 1].slice(0, 10)
  }
  return "—"
}

export function formatVisitMedListPlainText(opts: {
  doctorName: string
  datePrepared: string
  allergies: string
  meds: VisitMedSelection[]
  customItems: VisitCustomMedItem[]
  interactionNotes?: string[]
}): string {
  const lines: string[] = [
    `MEDICATION LIST FOR VISIT`,
    `Doctor: ${opts.doctorName || "My Doctor"}`,
    `Date prepared: ${opts.datePrepared}`,
    `Allergies: ${opts.allergies.trim() || "None listed"}`,
    "",
    "CURRENT MEDICATIONS:",
  ]
  const includedMeds = opts.meds.filter((m) => m.included)
  if (includedMeds.length === 0 && opts.customItems.length === 0) {
    lines.push("  (None selected)")
  }
  for (const m of includedMeds) {
    const status = m.takingNow ? "Taking now" : "Not currently taking"
    const meta = [
      m.howTakenNow ? `How taken: ${m.howTakenNow}` : null,
      m.prescriber ? `Prescriber: ${m.prescriber}` : null,
      m.startDate ? `Started: ${m.startDate}` : null,
      m.lastTaken && m.lastTaken !== "—" ? `Last taken: ${m.lastTaken}` : null,
    ]
      .filter(Boolean)
      .join(" | ")
    lines.push(`• ${m.name}${m.strength ? ` (${m.strength})` : ""} — ${status}${meta ? ` — ${meta}` : ""}`)
  }
  if (opts.customItems.length > 0) {
    lines.push("", "OTHER ITEMS FOR THIS VISIT (OTC / DROPS / SUPPLEMENTS):")
    for (const c of opts.customItems) {
      const status = c.takingNow ? "Taking now" : "Not currently taking"
      lines.push(
        `• ${c.name}${c.dose ? ` (${c.dose})` : ""} — ${status}${c.howUsed ? ` — ${c.howUsed}` : ""}${c.reason ? ` — Reason: ${c.reason}` : ""}`
      )
    }
  }
  if (opts.interactionNotes && opts.interactionNotes.length > 0) {
    lines.push("", "LABEL-BASED INTERACTION NOTES:")
    for (const note of opts.interactionNotes) {
      lines.push(`• Possible interaction noted on the label. For clinician review. (${note})`)
    }
  }
  return lines.join("\n")
}
