// Pure AG Account Tracker sync, conflict detection, one-time merge,
// offline queue compaction, and bulk-agent logic.
// Zero React or Supabase imports so unit tests run directly in Node.
// Never logs account emails, passwords, or secrets.

export interface AgLineData {
  id: string
  googleAccount: string
  usedOn: string
  nextAvailable: string
  status?: string
  notes: string
  isCustomGoogleAccount?: boolean
  agent: string
  statusReason?: string
  statusNote?: string
  statusNoteUpdatedAt?: string
  statusChangedWithoutNote?: boolean
}

export interface AgRowData {
  id: string
  label: string
  lines: AgLineData[]
  note?: string
  noteUpdatedAt?: string
  statusReason?: string
  statusNote?: string
  statusNoteUpdatedAt?: string
  statusChangedWithoutNote?: boolean
  locked?: boolean
  disabled?: boolean
  updatedAt?: string
}

export interface AgTrackerDayData {
  id: string
  title: string
  appName: string
  appTags?: string[]
  rows: AgRowData[]
  trackerNotes: string
  day?: string
}

export interface AgStorageDataShape {
  trackers: AgTrackerDayData[]
  activeTrackerIndex: number
  options: {
    customGoogleAccounts: string[]
    accountResetHours?: Record<string, number>
    customAppNames?: string[]
  }
}

export interface AgCloudAccountRow {
  user_id?: string
  id: string
  tracker_id: string
  tracker_title: string
  tracker_day: string
  app_name: string
  tracker_notes: string
  label: string
  google_email: string
  status: string
  status_reason: string
  status_note: string
  status_note_updated_at: string | null
  status_changed_without_note: boolean
  note?: string | null
  note_updated_at?: string | null
  locked: boolean
  disabled: boolean
  sort_order: number
  lines_json: AgLineData[]
  options_json?: Record<string, any>
  created_at?: string
  updated_at: string
}

export interface AgCloudAgentRow {
  user_id?: string
  account_id: string
  agent: string
  enabled: boolean
  updated_at: string
}

export interface AgFieldDiff {
  field: string
  localValue: string
  remoteValue: string
}

export interface AgConflictItem {
  accountId: string
  label: string
  trackerTitle: string
  localRow: AgCloudAccountRow
  remoteRow: AgCloudAccountRow
  diffs: AgFieldDiff[]
}

export interface AgMergeCandidate {
  accountId: string
  label: string
  trackerTitle: string
  kind: "new" | "conflict"
  localRow: AgCloudAccountRow
  remoteRow?: AgCloudAccountRow
  diffs: AgFieldDiff[]
}

export interface AgOfflineQueueOp {
  id: string
  accountId: string
  type: "upsert" | "delete"
  row?: AgCloudAccountRow
  agents?: AgCloudAgentRow[]
  baseUpdatedAt?: string | null
  queuedAt: string
}

export type BulkAgentAction = "add" | "remove" | "gemini_only" | "restore_previous"

export interface BulkAgentPreviewRow {
  rowIndex: number
  rowId: string
  label: string
  beforeAgents: string[]
  afterAgents: string[]
  willChange: boolean
  skippedReason?: string
}

export interface BulkAgentPlan {
  action: BulkAgentAction
  agentName: string
  rows: BulkAgentPreviewRow[]
  affectedCount: number
  skippedCount: number
  totalCount: number
}

export const AG_STATUS_REASON_DEFAULTS = [
  "Too many verification attempts",
  "Google verification denied",
  "Account locked or suspended",
  "Needs phone or recovery verification",
  "Out of quota",
  "Waiting for quota reset",
  "Not available in my region",
  "Agent not offered",
  "Working normally",
]

export const AG_STATUS_NOTE_MAX_LEN = 500
export const AG_ACCOUNT_NOTE_MAX_LEN = 1000

export function clampStatusNote(note: string): string {
  return String(note || "").slice(0, AG_STATUS_NOTE_MAX_LEN)
}

export function clampAccountNote(note: string): string {
  return String(note || "").slice(0, AG_ACCOUNT_NOTE_MAX_LEN)
}

export function extractSupabaseProjectRef(url?: string | null): string {
  if (!url) return "unknown"
  const m = String(url).match(/https?:\/\/([a-z0-9-]+)\.supabase\.co/i)
  return m ? m[1] : "unknown"
}

export function getEnvironmentBadgeInfo(hostname?: string, supabaseUrl?: string): {
  env: "Local" | "Live"
  projectRef: string
} {
  const host = String(hostname || "").toLowerCase()
  const isLocal = host === "localhost" || host === "127.0.0.1" || host.startsWith("192.168.")
  return {
    env: isLocal ? "Local" : "Live",
    projectRef: extractSupabaseProjectRef(supabaseUrl),
  }
}

export function getPrimaryRowStatus(row: AgRowData): string {
  const lines = Array.isArray(row.lines) ? row.lines : []
  let best = ""
  let bestUsed = ""
  for (const l of lines) {
    if (l.status && (!bestUsed || (l.usedOn || "") >= bestUsed)) {
      best = l.status
      bestUsed = l.usedOn || ""
    }
  }
  return best
}

export function getPrimaryRowEmail(row: AgRowData): string {
  const lines = Array.isArray(row.lines) ? row.lines : []
  for (const l of lines) {
    if (l.googleAccount && l.googleAccount.trim()) return l.googleAccount.trim()
  }
  return ""
}

export function getRowAgentNames(row: AgRowData): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const l of row.lines || []) {
    const a = String(l.agent || "").trim()
    if (a && !seen.has(a)) {
      seen.add(a)
      out.push(a)
    }
  }
  return out
}

/**
 * Converts client AgTrackerStorageData into normalized Supabase rows (ag_accounts + ag_account_agents).
 * Preserves every existing field losslessly.
 */
export function trackerDataToCloudRecords(
  data: AgStorageDataShape,
  nowIso: string = new Date().toISOString()
): { accounts: AgCloudAccountRow[]; agents: AgCloudAgentRow[] } {
  const accounts: AgCloudAccountRow[] = []
  const agents: AgCloudAgentRow[] = []
  const seenIds = new Set<string>()

  let sortIdx = 0
  for (let tIdx = 0; tIdx < (data.trackers || []).length; tIdx++) {
    const tr = data.trackers[tIdx]
    const trackerId = String(tr.id || `t-${tIdx}`)
    for (let rIdx = 0; rIdx < (tr.rows || []).length; rIdx++) {
      const row = tr.rows[rIdx]
      const rawId = String(row.id || `r-${tIdx}-${rIdx}`)
      const stableId = seenIds.has(rawId) ? `${trackerId}::${rawId}::${rIdx}` : rawId
      seenIds.add(stableId)

      const updatedAt = row.updatedAt || nowIso
      const accountRow: AgCloudAccountRow = {
        id: stableId,
        tracker_id: trackerId,
        tracker_title: String(tr.title || ""),
        tracker_day: String(tr.day || tr.title || ""),
        app_name: String(tr.appName || ""),
        tracker_notes: String(tr.trackerNotes || ""),
        label: String(row.label || ""),
        google_email: getPrimaryRowEmail(row),
        status: getPrimaryRowStatus(row),
        status_reason: String(row.statusReason || ""),
        status_note: clampStatusNote(row.statusNote || ""),
        status_note_updated_at: row.statusNoteUpdatedAt || null,
        status_changed_without_note: Boolean(row.statusChangedWithoutNote),
        note: row.note ? clampAccountNote(row.note) : null,
        note_updated_at: row.noteUpdatedAt || null,
        locked: Boolean(row.locked),
        disabled: Boolean(row.disabled),
        sort_order: sortIdx++,
        lines_json: Array.isArray(row.lines) ? row.lines : [],
        options_json:
          sortIdx === 1
            ? {
                ...(data.options as any),
                ...(Array.isArray(tr.appTags) && tr.appTags.length > 0
                  ? { _trackerAppTags: tr.appTags }
                  : {}),
              }
            : Array.isArray(tr.appTags) && tr.appTags.length > 0
              ? { _trackerAppTags: tr.appTags }
              : {},
        updated_at: updatedAt,
      }
      accounts.push(accountRow)

      for (const ag of getRowAgentNames(row)) {
        agents.push({
          account_id: stableId,
          agent: ag,
          enabled: true,
          updated_at: updatedAt,
        })
      }
    }
  }

  return { accounts, agents }
}

/**
 * Reconstructs AgTrackerStorageData from Supabase ag_accounts + ag_account_agents rows.
 */
export function cloudRecordsToTrackerData(
  accounts: AgCloudAccountRow[],
  fallbackOptions: AgStorageDataShape["options"] = { customGoogleAccounts: [] }
): AgStorageDataShape | null {
  if (!Array.isArray(accounts) || accounts.length === 0) return null

  const sorted = [...accounts].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const trackerMap = new Map<string, AgTrackerDayData>()
  let recoveredOptions = fallbackOptions

  for (const acc of sorted) {
    if (acc.options_json && Array.isArray(acc.options_json.customGoogleAccounts)) {
      recoveredOptions = {
        customGoogleAccounts: acc.options_json.customGoogleAccounts,
        ...(acc.options_json.accountResetHours
          ? { accountResetHours: acc.options_json.accountResetHours }
          : {}),
        ...(Array.isArray(acc.options_json.customAppNames)
          ? { customAppNames: acc.options_json.customAppNames }
          : {}),
      }
    }
    const tid = acc.tracker_id || acc.tracker_day || "default-day"
    let tr = trackerMap.get(tid)
    if (!tr) {
      const recoveredTags = Array.isArray(acc.options_json?._trackerAppTags)
        ? acc.options_json._trackerAppTags.map((x: any) => String(x || "").trim()).filter(Boolean)
        : undefined
      tr = {
        id: tid,
        title: acc.tracker_title || acc.tracker_day || "Tracker",
        appName: acc.app_name || "",
        ...(recoveredTags && recoveredTags.length > 0 ? { appTags: recoveredTags } : {}),
        rows: [],
        trackerNotes: acc.tracker_notes || "",
        day: acc.tracker_day || acc.tracker_title || "",
      }
      trackerMap.set(tid, tr)
    }

    tr.rows.push({
      id: acc.id,
      label: acc.label,
      lines: Array.isArray(acc.lines_json) ? acc.lines_json : [],
      note: acc.note ? clampAccountNote(acc.note) : "",
      noteUpdatedAt: acc.note_updated_at || undefined,
      statusReason: acc.status_reason || "",
      statusNote: acc.status_note || "",
      statusNoteUpdatedAt: acc.status_note_updated_at || undefined,
      statusChangedWithoutNote: Boolean(acc.status_changed_without_note),
      locked: Boolean(acc.locked),
      disabled: Boolean(acc.disabled),
      updatedAt: acc.updated_at,
    })
  }

  const trackers = Array.from(trackerMap.values())
  return {
    trackers,
    activeTrackerIndex: Math.max(0, trackers.length - 1),
    options: recoveredOptions,
  }
}

export function diffAccountRows(
  localRow: AgCloudAccountRow,
  remoteRow: AgCloudAccountRow
): AgFieldDiff[] {
  const diffs: AgFieldDiff[] = []
  const check = (field: string, a: string, b: string) => {
    if (a !== b) diffs.push({ field, localValue: a || "—", remoteValue: b || "—" })
  }

  check("Label", localRow.label, remoteRow.label)
  check("Status", localRow.status, remoteRow.status)
  check("Status Reason", localRow.status_reason, remoteRow.status_reason)
  check("Status Note", localRow.status_note, remoteRow.status_note)
  check("Account Note", localRow.note || "", remoteRow.note || "")
  check("Locked", localRow.locked ? "Yes" : "No", remoteRow.locked ? "Yes" : "No")
  check("Disabled", localRow.disabled ? "Yes" : "No", remoteRow.disabled ? "Yes" : "No")

  const localAgents = getRowAgentNames({ id: localRow.id, label: localRow.label, lines: localRow.lines_json }).join(", ")
  const remoteAgents = getRowAgentNames({ id: remoteRow.id, label: remoteRow.label, lines: remoteRow.lines_json }).join(", ")
  check("Agents", localAgents, remoteAgents)

  const localLinesSig = JSON.stringify(
    (localRow.lines_json || []).map((l) => ({
      agent: l.agent,
      status: l.status || "",
      usedOn: l.usedOn || "",
      nextAvailable: l.nextAvailable || "",
      notes: l.notes || "",
    }))
  )
  const remoteLinesSig = JSON.stringify(
    (remoteRow.lines_json || []).map((l) => ({
      agent: l.agent,
      status: l.status || "",
      usedOn: l.usedOn || "",
      nextAvailable: l.nextAvailable || "",
      notes: l.notes || "",
    }))
  )
  if (localLinesSig !== remoteLinesSig && diffs.every((d) => d.field !== "Agent Lines")) {
    diffs.push({
      field: "Agent Lines",
      localValue: `${(localRow.lines_json || []).length} line(s) (modified)`,
      remoteValue: `${(remoteRow.lines_json || []).length} line(s) (saved)`,
    })
  }

  return diffs
}

/**
 * Optimistic concurrency conflict check: compares baseUpdatedAt (when client loaded row)
 * against current remote updated_at. Never silently overwrites!
 */
export function detectOptimisticConflict(
  localRow: AgCloudAccountRow,
  remoteRow: AgCloudAccountRow | undefined,
  baseUpdatedAt: string | null | undefined
): AgConflictItem | null {
  if (!remoteRow) return null
  if (baseUpdatedAt && remoteRow.updated_at && remoteRow.updated_at !== baseUpdatedAt) {
    const diffs = diffAccountRows(localRow, remoteRow)
    if (diffs.length > 0) {
      return {
        accountId: localRow.id,
        label: localRow.label || remoteRow.label,
        trackerTitle: localRow.tracker_title || remoteRow.tracker_title,
        localRow,
        remoteRow,
        diffs,
      }
    }
  }
  return null
}

/**
 * Computes a one-time merge plan between local browser records and remote Supabase records.
 * Deduplicates matching (tracker_day + label) lines so identical entries aren't duplicated.
 * Never deletes remote records.
 */
export function computeBrowserMergePlan(
  localAccounts: AgCloudAccountRow[],
  remoteAccounts: AgCloudAccountRow[]
): AgMergeCandidate[] {
  const remoteById = new Map<string, AgCloudAccountRow>()
  const remoteByDayLabel = new Map<string, AgCloudAccountRow>()
  for (const r of remoteAccounts) {
    remoteById.set(r.id, r)
    const key = `${r.tracker_day.trim().toLowerCase()}::${r.label.trim().toLowerCase()}`
    if (!remoteByDayLabel.has(key)) remoteByDayLabel.set(key, r)
  }

  const seenLocalKeys = new Set<string>()
  const candidates: AgMergeCandidate[] = []

  for (const local of localAccounts) {
    const dedupKey = `${local.tracker_day.trim().toLowerCase()}::${local.label.trim().toLowerCase()}`
    if (seenLocalKeys.has(dedupKey)) continue
    seenLocalKeys.add(dedupKey)

    const remoteMatch = remoteById.get(local.id) || remoteByDayLabel.get(dedupKey)
    if (!remoteMatch) {
      candidates.push({
        accountId: local.id,
        label: local.label,
        trackerTitle: local.tracker_title || local.tracker_day,
        kind: "new",
        localRow: local,
        diffs: [],
      })
    } else {
      const diffs = diffAccountRows(local, remoteMatch)
      if (diffs.length > 0) {
        candidates.push({
          accountId: remoteMatch.id,
          label: local.label || remoteMatch.label,
          trackerTitle: local.tracker_title || remoteMatch.tracker_title,
          kind: "conflict",
          localRow: { ...local, id: remoteMatch.id },
          remoteRow: remoteMatch,
          diffs,
        })
      }
    }
  }

  return candidates
}

/**
 * Compacts offline queue operations per accountId (last write wins locally;
 * delete overrides earlier upserts; upsert after delete restores).
 */
export function compactOfflineQueue(queue: AgOfflineQueueOp[]): AgOfflineQueueOp[] {
  const byAccount = new Map<string, AgOfflineQueueOp>()
  for (const op of queue) {
    const prev = byAccount.get(op.accountId)
    if (!prev) {
      byAccount.set(op.accountId, op)
    } else {
      byAccount.set(op.accountId, {
        ...op,
        baseUpdatedAt: prev.baseUpdatedAt ?? op.baseUpdatedAt ?? null,
      })
    }
  }
  return Array.from(byAccount.values())
}

// ============================================================================
// BULK AGENT OPERATIONS & TRI-STATE SUMMARY
// ============================================================================

export function getAgentTriState(
  rows: AgRowData[],
  agentName: string
): { state: "all_on" | "all_off" | "mixed"; onCount: number; totalCount: number } {
  const totalCount = rows.length
  if (totalCount === 0) return { state: "all_off", onCount: 0, totalCount: 0 }
  let onCount = 0
  for (const row of rows) {
    if (getRowAgentNames(row).includes(agentName)) onCount++
  }
  const state = onCount === 0 ? "all_off" : onCount === totalCount ? "all_on" : "mixed"
  return { state, onCount, totalCount }
}

export function buildBulkAgentPlan(
  rows: AgRowData[],
  action: BulkAgentAction,
  agentName: string,
  previousAgentsByRowId?: Record<string, string[]>
): BulkAgentPlan {
  const cleanAgent = agentName.trim()
  const previewRows: BulkAgentPreviewRow[] = []
  let affectedCount = 0
  let skippedCount = 0

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const beforeAgents = getRowAgentNames(row)
    if (row.locked || row.disabled) {
      skippedCount++
      previewRows.push({
        rowIndex: i,
        rowId: row.id,
        label: row.label,
        beforeAgents,
        afterAgents: beforeAgents,
        willChange: false,
        skippedReason: row.locked ? "Skipped (locked)" : "Skipped (disabled)",
      })
      continue
    }

    let afterAgents = [...beforeAgents]
    if (action === "add" && cleanAgent) {
      if (!afterAgents.includes(cleanAgent)) afterAgents.push(cleanAgent)
    } else if (action === "remove" && cleanAgent) {
      afterAgents = afterAgents.filter((a) => a !== cleanAgent)
    } else if (action === "gemini_only") {
      afterAgents = ["Gemini"]
    } else if (action === "restore_previous") {
      const prev = previousAgentsByRowId?.[row.id]
      if (Array.isArray(prev)) afterAgents = [...prev]
    }

    const willChange =
      beforeAgents.length !== afterAgents.length ||
      beforeAgents.some((a, idx) => afterAgents[idx] !== a)
    if (willChange) affectedCount++

    previewRows.push({
      rowIndex: i,
      rowId: row.id,
      label: row.label,
      beforeAgents,
      afterAgents,
      willChange,
    })
  }

  return {
    action,
    agentName: cleanAgent,
    rows: previewRows,
    affectedCount,
    skippedCount,
    totalCount: rows.length,
  }
}

export function applyBulkAgentPlanToRows(
  rows: AgRowData[],
  plan: BulkAgentPlan,
  excludedRowIds: Set<string>,
  makeLineId: () => string
): AgRowData[] {
  const previewById = new Map(plan.rows.map((p) => [p.rowId, p]))
  const nowIso = new Date().toISOString()

  return rows.map((row) => {
    const p = previewById.get(row.id)
    if (!p || !p.willChange || p.skippedReason || excludedRowIds.has(row.id)) {
      return row
    }

    const desiredSet = new Set(p.afterAgents)
    // Keep existing lines whose agent is in desiredSet
    const keptLines = (row.lines || []).filter((l) => desiredSet.has(String(l.agent || "").trim()))
    const presentAgents = new Set(keptLines.map((l) => String(l.agent || "").trim()))
    const addedLines: AgLineData[] = []
    for (const ag of p.afterAgents) {
      if (!presentAgents.has(ag)) {
        addedLines.push({
          id: makeLineId(),
          googleAccount: row.label,
          usedOn: "",
          nextAvailable: "",
          status: "",
          notes: "",
          agent: ag,
        })
      }
    }

    return {
      ...row,
      lines: [...keptLines, ...addedLines],
      updatedAt: nowIso,
    }
  })
}
