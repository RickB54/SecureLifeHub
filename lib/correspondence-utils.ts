"use client"

export type CorrespondenceDirection = "outbound" | "inbound"

export const CORRESPONDENCE_METHODS = [
  "Phone call",
  "In person",
  "Patient portal message",
  "Email",
  "Fax",
  "Text",
  "Video call",
  "Letter/mail",
  "Voicemail",
] as const
export type CorrespondenceMethod = (typeof CORRESPONDENCE_METHODS)[number]

export const CORRESPONDENCE_ROLES = [
  "Doctor",
  "Nurse",
  "Secretary/Front desk",
  "Billing",
  "Lab/Imaging",
  "Pharmacy",
  "Insurance",
  "Other",
] as const
export type CorrespondencePersonRole = (typeof CORRESPONDENCE_ROLES)[number]

export const CORRESPONDENCE_CATEGORIES = [
  "Appointment/scheduling",
  "Lab/bloodwork",
  "Test/imaging order",
  "Referral",
  "Prescription/refill",
  "Billing/insurance",
  "Results",
  "Records request",
  "Symptoms/question",
  "Other",
] as const

export const REQUEST_ITEM_STATUSES = [
  "Requested",
  "Scheduled",
  "Done",
  "Results received",
] as const
export type CorrespondenceRequestStatus = (typeof REQUEST_ITEM_STATUSES)[number]

export const FOLLOW_UP_STATUSES = [
  "Open",
  "Waiting on them",
  "Done",
] as const
export type CorrespondenceFollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number]

export type CorrespondenceOwedBy = "me" | "them"

export interface CorrespondenceRequestItem {
  id: string
  text: string
  status: CorrespondenceRequestStatus
}

export interface CorrespondenceLinkedRecord {
  id: string
  title: string
  kind:
    | "Lab Result"
    | "Appointment"
    | "Medication"
    | "Note"
    | "Letter"
    | "Referral"
    | "Visit Summary"
    | "Medical History"
  tab?: string
}

export interface CorrespondenceEntry {
  id: string
  subject: string
  date: string // YYYY-MM-DD local
  time: string // HH:mm local
  direction: CorrespondenceDirection
  method: CorrespondenceMethod
  providerId: string
  providerName: string
  providerType: "doctor" | "facility"
  personName: string
  personRole: CorrespondencePersonRole
  category: string
  summary: string
  whatIAskedFor: string
  whatTheyToldMe: string
  outcome: string
  requests: CorrespondenceRequestItem[]
  followUpNeeded: boolean
  followUpDate: string // YYYY-MM-DD local
  followUpStatus: CorrespondenceFollowUpStatus
  followUpOwedBy: CorrespondenceOwedBy
  referenceNumber: string
  callbackPhone: string
  duration: string
  healthIssueIds: string[]
  linkedRecords: CorrespondenceLinkedRecord[]
  tags: string[]
  important: boolean
  replyToId?: string
  createdAt?: string
  createdAtMeta?: string
  lastEditedAt?: string
  rawRecord?: any
}

export interface CorrespondenceQuickTemplate {
  id: string
  label: string
  direction: CorrespondenceDirection
  method: CorrespondenceMethod
  category: string
  subject: string
  followUpNeeded: boolean
  followUpOwedBy: CorrespondenceOwedBy
  sampleRequests?: string[]
}

export const CORRESPONDENCE_QUICK_TEMPLATES: CorrespondenceQuickTemplate[] = [
  {
    id: "bloodwork",
    label: "Requested bloodwork",
    direction: "outbound",
    method: "Phone call",
    category: "Lab/bloodwork",
    subject: "Requested bloodwork / lab panel",
    followUpNeeded: true,
    followUpOwedBy: "them",
    sampleRequests: ["Full bloodwork"],
  },
  {
    id: "scheduling",
    label: "Scheduling call",
    direction: "outbound",
    method: "Phone call",
    category: "Appointment/scheduling",
    subject: "Appointment scheduling call",
    followUpNeeded: false,
    followUpOwedBy: "me",
  },
  {
    id: "refill",
    label: "Refill request",
    direction: "outbound",
    method: "Phone call",
    category: "Prescription/refill",
    subject: "Prescription refill request",
    followUpNeeded: true,
    followUpOwedBy: "them",
  },
  {
    id: "results",
    label: "Results call-back",
    direction: "inbound",
    method: "Phone call",
    category: "Results",
    subject: "Lab / test results call-back",
    followUpNeeded: false,
    followUpOwedBy: "me",
  },
  {
    id: "billing",
    label: "Billing/insurance call",
    direction: "outbound",
    method: "Phone call",
    category: "Billing/insurance",
    subject: "Billing / insurance inquiry",
    followUpNeeded: true,
    followUpOwedBy: "them",
  },
]

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

export function getLocalTodayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function getLocalNowTime(): string {
  const d = new Date()
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatLocalMmDdYyyy(iso?: string): string {
  if (!iso) return ""
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return iso
  return `${m[2]}-${m[3]}-${m[1]}`
}

export function formatTime12h(hhmm?: string): string {
  if (!hhmm) return ""
  const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return hhmm
  const h = Number(m[1])
  const min = m[2]
  const ampm = h >= 12 ? "PM" : "AM"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${min} ${ampm}`
}

export function formatLocalDateTimeStamp(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, "0")
  const min = String(d.getMinutes()).padStart(2, "0")
  return `${mm}-${dd}-${yyyy} · ${formatTime12h(`${hh}:${min}`)}`
}

export function getThreadRootId(
  entry: CorrespondenceEntry,
  byId: Map<string, CorrespondenceEntry>
): string {
  let curr: CorrespondenceEntry | undefined = entry
  const visited = new Set<string>()
  while (curr?.replyToId && !visited.has(curr.id)) {
    visited.add(curr.id)
    const parent = byId.get(curr.replyToId)
    if (!parent) break
    curr = parent
  }
  return curr?.id || entry.id
}

export function isCorrespondenceRecord(rec: any): boolean {
  if (!rec) return false
  return (
    rec.category === "Correspondence" ||
    rec.item_metadata?.is_correspondence === true ||
    rec.item_metadata?.custom_type === "correspondence-log"
  )
}

function normalizeStoredTime(rawTime: unknown, fallbackIso?: string): string {
  const s = String(rawTime || "").trim()
  if (s) {
    const m24 = s.match(/^(\d{1,2}):(\d{2})$/)
    if (m24) return `${pad2(Number(m24[1]))}:${m24[2]}`
    const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
    if (m12) {
      let h = Number(m12[1])
      const min = m12[2]
      const ampm = m12[3].toUpperCase()
      if (ampm === "PM" && h < 12) h += 12
      if (ampm === "AM" && h === 12) h = 0
      return `${pad2(h)}:${min}`
    }
  }
  if (fallbackIso) {
    const d = new Date(fallbackIso)
    if (!isNaN(d.getTime())) {
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    }
  }
  return ""
}

function dateIsoFromTimestamp(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function parseCorrespondenceRecord(rec: any): CorrespondenceEntry {
  const m = rec?.item_metadata || {}
  const fallbackIso = m.createdAtMeta || rec.created_at
  const resolvedTime = normalizeStoredTime(m.time, fallbackIso)
  const resolvedDate = String(m.date || dateIsoFromTimestamp(fallbackIso) || "")
  return {
    id: String(rec.id),
    subject: String(rec.title || m.subject || "Correspondence"),
    date: resolvedDate,
    time: resolvedTime,
    direction: m.direction === "inbound" ? "inbound" : "outbound",
    method: (CORRESPONDENCE_METHODS.includes(m.method) ? m.method : "Phone call") as CorrespondenceMethod,
    providerId: String(m.providerId || ""),
    providerName: String(m.providerName || ""),
    providerType: m.providerType === "facility" ? "facility" : "doctor",
    personName: String(m.personName || ""),
    personRole: (CORRESPONDENCE_ROLES.includes(m.personRole) ? m.personRole : "Secretary/Front desk") as CorrespondencePersonRole,
    category: String(m.category || "Other"),
    summary: String(m.summary || ""),
    whatIAskedFor: String(m.whatIAskedFor || ""),
    whatTheyToldMe: String(m.whatTheyToldMe || ""),
    outcome: String(m.outcome || ""),
    requests: Array.isArray(m.requests) ? m.requests : [],
    followUpNeeded: Boolean(m.followUpNeeded),
    followUpDate: String(m.followUpDate || ""),
    followUpStatus: (FOLLOW_UP_STATUSES.includes(m.followUpStatus) ? m.followUpStatus : "Open") as CorrespondenceFollowUpStatus,
    followUpOwedBy: m.followUpOwedBy === "them" ? "them" : "me",
    referenceNumber: String(m.referenceNumber || ""),
    callbackPhone: String(m.callbackPhone || ""),
    duration: String(m.duration || ""),
    healthIssueIds: Array.isArray(m.healthIssueIds) ? m.healthIssueIds : [],
    linkedRecords: Array.isArray(m.linkedRecords) ? m.linkedRecords : [],
    tags: Array.isArray(m.tags) ? m.tags : [],
    important: Boolean(m.important),
    replyToId: typeof m.replyToId === "string" && m.replyToId.trim() ? m.replyToId.trim() : undefined,
    createdAt: rec.created_at,
    createdAtMeta: typeof m.createdAtMeta === "string" && m.createdAtMeta ? m.createdAtMeta : rec.created_at,
    lastEditedAt: typeof m.lastEditedAt === "string" && m.lastEditedAt ? m.lastEditedAt : (typeof m.lastModified === "string" ? m.lastModified : rec.updated_at),
    rawRecord: rec,
  }
}

export function extractCorrespondenceEntries(records: any[]): CorrespondenceEntry[] {
  return (records || [])
    .filter(isCorrespondenceRecord)
    .map(parseCorrespondenceRecord)
    .sort((a, b) => {
      const da = `${a.date} ${a.time}`
      const db = `${b.date} ${b.time}`
      return db.localeCompare(da)
    })
}

export function isEntryOpenFollowUp(entry: CorrespondenceEntry): boolean {
  return entry.followUpNeeded && entry.followUpStatus !== "Done"
}

export function getOpenFollowUps(entries: CorrespondenceEntry[]): CorrespondenceEntry[] {
  return entries.filter(isEntryOpenFollowUp).sort((a, b) => {
    const da = a.followUpDate || "9999-12-31"
    const db = b.followUpDate || "9999-12-31"
    return da.localeCompare(db) || b.date.localeCompare(a.date)
  })
}

export function getProviderCorrespondenceStats(
  entries: CorrespondenceEntry[],
  providerId: string,
  providerName?: string
): { count: number; lastContactDate: string; openFollowUpsCount: number } {
  const normName = (providerName || "").trim().toLowerCase()
  const matching = entries.filter(
    (e) =>
      (providerId && e.providerId === providerId) ||
      (normName && e.providerName.trim().toLowerCase() === normName)
  )
  const openFollowUpsCount = matching.filter(isEntryOpenFollowUp).length
  const lastContactDate = matching.length > 0 ? matching[0].date : ""
  return { count: matching.length, lastContactDate, openFollowUpsCount }
}

/** Extract linkable Health Hub records from already-loaded records (zero extra queries) */
export function extractLinkableRecords(records: any[]): CorrespondenceLinkedRecord[] {
  const out: CorrespondenceLinkedRecord[] = []
  for (const r of records || []) {
    if (!r?.id || !r?.title) continue
    if (isCorrespondenceRecord(r)) continue
    const meta = r.item_metadata || {}
    if (meta.is_doctor || meta.is_facility || r.category === "My Doctors" || r.category === "Medical Facilities") continue

    let kind: CorrespondenceLinkedRecord["kind"] | null = null
    let tab = "overview"

    if (meta.is_medication || r.category === "Medications") {
      kind = "Medication"
      tab = "meds"
    } else if (meta.is_appointment || r.category === "Appointments") {
      kind = "Appointment"
      tab = "appointments"
    } else if (r.category === "Lab Results" || meta.is_lab_result) {
      kind = "Lab Result"
      tab = "labs"
    } else if (r.category === "Visit Summary" || meta.is_visit_summary) {
      kind = "Visit Summary"
      tab = "visit-hub"
    } else if (r.category === "Referrals" || meta.is_referral) {
      kind = "Referral"
      tab = "visit-hub"
    } else if (r.category === "Letters" || meta.is_letter) {
      kind = "Letter"
      tab = "visit-hub"
    } else if (r.category === "Medical History" || meta.is_medical_history) {
      kind = "Medical History"
      tab = "medical-history"
    } else if (r.category === "Notes" || meta.is_note) {
      kind = "Note"
      tab = "visit-hub"
    }

    if (kind) {
      out.push({ id: String(r.id), title: String(r.title), kind, tab })
    }
  }
  return out.sort((a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title))
}

export function buildCorrespondencePayload(entry: Omit<CorrespondenceEntry, "id" | "rawRecord" | "createdAt">) {
  const nowIso = new Date().toISOString()
  return {
    type: "health-records",
    category: "Correspondence",
    title: entry.subject.trim() || "Correspondence",
    item_metadata: {
      is_correspondence: true,
      custom_type: "correspondence-log",
      subject: entry.subject.trim() || "Correspondence",
      date: entry.date,
      time: entry.time,
      direction: entry.direction,
      method: entry.method,
      providerId: entry.providerId,
      providerName: entry.providerName,
      providerType: entry.providerType,
      personName: entry.personName,
      personRole: entry.personRole,
      category: entry.category,
      summary: entry.summary,
      whatIAskedFor: entry.whatIAskedFor,
      whatTheyToldMe: entry.whatTheyToldMe,
      outcome: entry.outcome,
      requests: entry.requests,
      followUpNeeded: entry.followUpNeeded,
      followUpDate: entry.followUpDate,
      followUpStatus: entry.followUpStatus,
      followUpOwedBy: entry.followUpOwedBy,
      referenceNumber: entry.referenceNumber,
      callbackPhone: entry.callbackPhone,
      duration: entry.duration,
      healthIssueIds: entry.healthIssueIds,
      linkedRecords: entry.linkedRecords,
      tags: entry.tags,
      important: entry.important,
      replyToId: entry.replyToId || "",
      createdAtMeta: entry.createdAtMeta || nowIso,
      lastEditedAt: nowIso,
      lastModified: nowIso,
    },
  }
}

export function exportCorrespondenceCsv(entries: CorrespondenceEntry[], filenamePrefix = "Correspondence_Log") {
  const headers = [
    "Date",
    "Time",
    "Provider",
    "Direction",
    "Method",
    "Category",
    "Subject",
    "Person Spoken To",
    "Role",
    "Summary",
    "What I Asked For",
    "What They Told Me",
    "Outcome",
    "Requests / Orders",
    "Follow-Up Needed",
    "Follow-Up Date",
    "Follow-Up Status",
    "Next Step Owed By",
    "Reference #",
    "Callback Phone",
    "Duration",
    "Linked Records",
    "Tags",
    "Important",
  ]
  const rows = entries.map((e) =>
    [
      formatLocalMmDdYyyy(e.date),
      formatTime12h(e.time),
      e.providerName,
      e.direction === "outbound" ? "I contacted them" : "They contacted me",
      e.method,
      e.category,
      e.subject,
      e.personName,
      e.personRole,
      e.summary,
      e.whatIAskedFor,
      e.whatTheyToldMe,
      e.outcome,
      e.requests.map((r) => `${r.text} [${r.status}]`).join("; "),
      e.followUpNeeded ? "Yes" : "No",
      formatLocalMmDdYyyy(e.followUpDate),
      e.followUpNeeded ? e.followUpStatus : "",
      e.followUpNeeded ? (e.followUpOwedBy === "me" ? "Me" : "Them") : "",
      e.referenceNumber,
      e.callbackPhone,
      e.duration,
      e.linkedRecords.map((l) => `${l.kind}: ${l.title}`).join("; "),
      e.tags.join(", "),
      e.important ? "Yes" : "No",
    ]
      .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
      .join(",")
  )
  const csv = [headers.join(","), ...rows].join("\n")
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${filenamePrefix}_${getLocalTodayIso()}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function printCorrespondenceReport(entries: CorrespondenceEntry[], title = "Correspondence Log") {
  const win = window.open("", "_blank")
  if (!win) return
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>")

  const rowsHtml = entries
    .map(
      (e) => `<article class="entry">
        <div class="head">
          <div>
            <strong>${esc(e.subject)}</strong>
            ${e.important ? '<span class="star">★ Important</span>' : ""}
            <div class="meta">${esc(formatLocalMmDdYyyy(e.date))} ${esc(formatTime12h(e.time))} &bull; ${esc(e.providerName || "No provider")} &bull; ${esc(e.direction === "outbound" ? "I contacted them" : "They contacted me")} via ${esc(e.method)} &bull; ${esc(e.category)}</div>
          </div>
          ${e.followUpNeeded ? `<span class="fu ${e.followUpStatus === "Done" ? "done" : "open"}">Follow-up: ${esc(e.followUpStatus)}${e.followUpDate ? ` (${esc(formatLocalMmDdYyyy(e.followUpDate))})` : ""} — ${e.followUpOwedBy === "me" ? "Me" : "Them"}</span>` : ""}
        </div>
        ${e.personName ? `<p><strong>Spoke with:</strong> ${esc(e.personName)} (${esc(e.personRole)})</p>` : ""}
        ${e.summary ? `<p><strong>Summary:</strong> ${esc(e.summary)}</p>` : ""}
        ${e.whatIAskedFor ? `<p><strong>What I asked for:</strong> ${esc(e.whatIAskedFor)}</p>` : ""}
        ${e.whatTheyToldMe ? `<p><strong>What they told me:</strong> ${esc(e.whatTheyToldMe)}</p>` : ""}
        ${e.outcome ? `<p><strong>Outcome:</strong> ${esc(e.outcome)}</p>` : ""}
        ${e.requests.length > 0 ? `<p><strong>Requests / Orders:</strong> ${e.requests.map((r) => `${esc(r.text)} <em>[${esc(r.status)}]</em>`).join("; ")}</p>` : ""}
        ${e.linkedRecords.length > 0 ? `<p><strong>Linked records:</strong> ${e.linkedRecords.map((l) => `${esc(l.kind)}: ${esc(l.title)}`).join("; ")}</p>` : ""}
        ${(e.referenceNumber || e.callbackPhone || e.duration) ? `<p class="meta">${[e.referenceNumber ? `Ref: ${esc(e.referenceNumber)}` : "", e.callbackPhone ? `Callback: ${esc(e.callbackPhone)}` : "", e.duration ? `Duration: ${esc(e.duration)}` : ""].filter(Boolean).join(" • ")}</p>` : ""}
      </article>`
    )
    .join("")

  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${esc(title)}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 10pt; color: #0f172a; margin: 22px; }
      h1 { margin: 0 0 4px; font-size: 16pt; }
      .sub { font-size: 9pt; color: #475569; margin-bottom: 14px; border-bottom: 2px solid #1e293b; padding-bottom: 6px; }
      .entry { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px; }
      .meta { font-size: 8.5pt; color: #475569; }
      .star { color: #b45309; font-weight: 700; margin-left: 6px; font-size: 9pt; }
      .fu { padding: 2px 7px; border-radius: 4px; font-size: 8.5pt; font-weight: 700; white-space: nowrap; }
      .fu.open { background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
      .fu.done { background: #dcfce7; color: #166534; border: 1px solid #22c55e; }
      p { margin: 3px 0; line-height: 1.4; }
    </style></head><body>
    <h1>${esc(title)}</h1>
    <div class="sub">${entries.length} entr${entries.length === 1 ? "y" : "ies"} &bull; Printed ${new Date().toLocaleDateString()} &bull; Personal log only — not medical advice.</div>
    ${rowsHtml || "<p>No correspondence entries.</p>"}
    <script>window.onload=function(){window.print();}</script></body></html>`)
  win.document.close()
}
