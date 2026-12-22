"use client"

import { supabase } from "@/lib/supabase"
import { DASHBOARD_TILE_LABELS, resolveDashboardParentId } from "@/lib/dashboard-settings"
import { getRecordsForItem } from "@/lib/export-utils"
import { stripSecretsFromExport } from "@/lib/module-registry"
import { getUserLocalItem, setUserLocalItem } from "@/lib/user-storage"

export interface BackupAppPayload {
  appId: string
  label: string
  summary: string
  counts: Record<string, number>
  vaultRecords?: any[]
  localKeys?: Record<string, any>
  supabaseTables?: Record<string, any[]>
}

export interface SlhMultiAppBackupV2 {
  format: "slh-multi-app-backup-v2"
  exportedAt: string
  appCount: number
  includeImages: boolean
  apps: Record<string, BackupAppPayload>
}

export interface EncryptedBackupEnvelope {
  slh_encrypted_backup: true
  version: "1.0"
  kdf: "PBKDF2-SHA256"
  iterations: number
  salt: string
  iv: string
  ciphertext: string
}

const JOURNAL_LOCAL_KEYS = [
  "projects",
  "todos",
  "ideas",
  "customFields",
  "journal-shared-options",
  "journal-settings",
  "journal-paid-services",
]

const AG_TRACKER_LOCAL_KEYS = [
  "slh-ag-account-tracker-v1",
  "slh-ag-tracker-history",
  "slh-ag-tracker-carryover",
  "slh-ag-tracker-agents",
]

const CALENDAR_LOCAL_KEYS = [
  "slh_calendar_full_settings_v1",
  "slh_calendar_section_mapping_v1",
  "slh_calendar_view_pref_v1",
]

function stripInlineImages(value: any): any {
  if (value === null || value === undefined) return value
  if (typeof value === "string") {
    if (value.startsWith("data:image/") && value.length > 256) {
      return "[image omitted — enable 'Include images/attachments' to include]"
    }
    return value
  }
  if (Array.isArray(value)) return value.map(stripInlineImages)
  if (typeof value === "object") {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
      if (k === "images" && Array.isArray(v)) {
        out[k] = []
        continue
      }
      out[k] = stripInlineImages(v)
    }
    return out
  }
  return value
}

function sanitizeSSRecord(rec: any, includeSensitive: boolean): any {
  if (includeSensitive) return rec
  const clone = JSON.parse(JSON.stringify(rec))
  const m = clone.item_metadata || {}
  if (m.referenceNumber) m.referenceNumber = "••••"
  if (m.ssn) m.ssn = "••••"
  if (m.medicareNumber) m.medicareNumber = "••••"
  clone.item_metadata = m
  return clone
}

function readParsedLocal(userId: string, baseKey: string): any {
  const raw = getUserLocalItem(userId, baseKey)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

function toBase64(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
}

export async function encryptBackupJson(plainText: string, password: string): Promise<EncryptedBackupEnvelope> {
  const iterations = 150000
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveAesKey(password, salt, iterations)
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plainText)
  )
  return {
    slh_encrypted_backup: true,
    version: "1.0",
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  }
}

export async function decryptBackupJson(envelope: EncryptedBackupEnvelope, password: string): Promise<any> {
  try {
    const salt = fromBase64(envelope.salt)
    const iv = fromBase64(envelope.iv)
    const cipherBytes = fromBase64(envelope.ciphertext)
    const key = await deriveAesKey(password, salt, envelope.iterations || 150000)
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      cipherBytes as BufferSource
    )
    return JSON.parse(new TextDecoder().decode(decrypted))
  } catch {
    throw new Error("Wrong password or corrupted encrypted backup file.")
  }
}

export interface BuildBackupOptions {
  userId: string
  selectedAppIds: string[]
  vaultRecords: any[]
  includeImages?: boolean
  includeSSPaperwork?: boolean
  includeSSSensitive?: boolean
}

/**
 * Builds an on-demand backup ONLY for the selected apps of the signed-in user.
 * Minimal egress: queries only the selected external Supabase tables with explicit column lists (never select *).
 */
export async function buildPerAppBackup(opts: BuildBackupOptions): Promise<SlhMultiAppBackupV2> {
  const { userId, selectedAppIds, vaultRecords, includeImages = false, includeSSPaperwork = false, includeSSSensitive = false } = opts
  const apps: Record<string, BackupAppPayload> = {}

  const clean = (val: any) => {
    const noSecrets = stripSecretsFromExport(val)
    return includeImages ? noSecrets : stripInlineImages(noSecrets)
  }

  for (const rawAppId of selectedAppIds) {
    const appId = resolveDashboardParentId(rawAppId)
    if (appId === "google-calendar-connection" || appId === "bank-import") continue // Never export OAuth connection tokens
    if (apps[appId]) continue // Already handled via parent mapping
    const label = (DASHBOARD_TILE_LABELS as Record<string, string>)[appId] || appId

    if (appId === "passwords") {
      // Include full password/login Vault rows (with encrypted history & reuse_workflow), folders, and audit criteria
      const [vaultRes, foldersRes] = await Promise.all([
        supabase
          .from("vault_items")
          .select("id, type, title, username, password, website, category, folder_id, is_favorite, is_archived, notes, item_metadata, created_at, updated_at")
          .eq("user_id", userId)
          .in("type", ["password", "login"]),
        supabase
          .from("folders")
          .select("id, name, parent_id, created_at")
          .eq("user_id", userId),
      ])
      const vaultRows = clean(vaultRes.data && vaultRes.data.length > 0 ? vaultRes.data : getRecordsForItem("passwords", vaultRecords))
      const folderRows = clean(foldersRes.data || [])
      const localKeys: Record<string, any> = {}
      const auditCrit = readParsedLocal(userId, "slh_security_audit_criteria_v1")
      if (auditCrit !== null) localKeys["slh_security_audit_criteria_v1"] = clean(auditCrit)
      apps[appId] = {
        appId,
        label,
        summary: `${vaultRows.length} Vault logins (incl. Security Audit history), ${folderRows.length} folders`,
        counts: { records: vaultRows.length, folders: folderRows.length },
        vaultRecords: vaultRows,
        localKeys,
        supabaseTables: { folders: folderRows },
      }
      continue
    }

    if (appId === "contacts") {
      const [catRes, contactsRes] = await Promise.all([
        supabase.from("contact_categories").select("id, name, color, created_at").eq("user_id", userId),
        supabase
          .from("contacts")
          .select("id, contact_type, display_name, prefix, first_name, middle_name, last_name, suffix, phonetic_first, phonetic_middle, phonetic_last, nickname, file_as, company, job_title, department, primary_phone, primary_email, phones, emails, addresses, websites, birthday, other_dates, relationships, custom_fields, category_ids, is_favorite, notes, deleted_at, created_at, updated_at")
          .eq("user_id", userId),
      ])
      const categories = clean(catRes.data || [])
      const contacts = clean(contactsRes.data || [])
      apps[appId] = {
        appId,
        label,
        summary: `${contacts.length} contacts, ${categories.length} categories`,
        counts: { contacts: contacts.length, categories: categories.length },
        supabaseTables: { contact_categories: categories, contacts },
      }
      continue
    }

    if (appId === "todo") {
      const [listsRes, tagsRes, itemsRes] = await Promise.all([
        supabase.from("todo_lists").select("id, name, color, icon, sort_order, is_default, created_at").eq("user_id", userId),
        supabase.from("todo_tags").select("id, name, color, created_at").eq("user_id", userId),
        supabase
          .from("todo_items")
          .select("id, list_id, title, notes, status, priority, is_starred, due_date, due_time, reminder_at, recurrence, tag_ids, subtasks, sort_order, completed_at, deleted_at, created_at, updated_at")
          .eq("user_id", userId),
      ])
      const lists = clean(listsRes.data || [])
      const tags = clean(tagsRes.data || [])
      const items = clean(itemsRes.data || [])
      apps[appId] = {
        appId,
        label,
        summary: `${items.length} tasks, ${lists.length} lists, ${tags.length} tags`,
        counts: { tasks: items.length, lists: lists.length, tags: tags.length },
        supabaseTables: { todo_lists: lists, todo_tags: tags, todo_items: items },
      }
      continue
    }

    if (appId === "memories" || appId === "paintings") {
      const [itemsRes, colsRes, settingsRes] = await Promise.all([
        supabase
          .from("showcase_items")
          .select("id, page, source, source_id, url, title, collection, tags, taken_at, sort, notes, updated_at")
          .eq("user_id", userId)
          .eq("page", appId),
        supabase
          .from("showcase_collections")
          .select("id, page, name, kind, youtube_playlist_id, cover_video_id, sort, updated_at")
          .eq("user_id", userId)
          .eq("page", appId),
        supabase
          .from("showcase_settings")
          .select("page, settings, updated_at")
          .eq("page", appId),
      ])
      const items = clean(itemsRes.data || [])
      const collections = clean(colsRes.data || [])
      const showcaseSettings = clean(settingsRes.data || [])
      apps[appId] = {
        appId,
        label,
        summary: `${items.length} item(s), ${collections.length} collection(s)`,
        counts: { items: items.length, collections: collections.length, settings: showcaseSettings.length },
        supabaseTables: {
          showcase_items: items,
          showcase_collections: collections,
          showcase_settings: showcaseSettings,
        },
      }
      continue
    }

    if (appId === "type-sticky-notes") {
      const [nbRes, secRes, noteRes] = await Promise.all([
        supabase.from("sticky_notebooks").select("id, name, created_at").eq("user_id", userId),
        supabase.from("sticky_sections").select("id, notebook_id, name, created_at").eq("user_id", userId),
        supabase
          .from("sticky_notes")
          .select("id, section_id, title, content, tags, is_pinned, is_locked, versions, source_app, source_screen, source_route, source_record_id, created_at, updated_at")
          .eq("user_id", userId),
      ])
      const notebooks = clean(nbRes.data || [])
      const sections = clean(secRes.data || [])
      const stickyNotes = clean(noteRes.data || [])
      const secureNotesVault = clean(getRecordsForItem("type-sticky-notes", vaultRecords))
      apps[appId] = {
        appId,
        label,
        summary: `${stickyNotes.length} sticky notes, ${secureNotesVault.length} Secure Notes`,
        counts: { stickyNotes: stickyNotes.length, secureNotes: secureNotesVault.length },
        vaultRecords: secureNotesVault,
        supabaseTables: { sticky_notebooks: notebooks, sticky_sections: sections, sticky_notes: stickyNotes },
      }
      continue
    }

    if (appId === "type-app-dev-journal") {
      const localKeys: Record<string, any> = {}
      for (const k of JOURNAL_LOCAL_KEYS) {
        const parsed = readParsedLocal(userId, k)
        if (parsed !== null) localKeys[k] = clean(parsed)
      }
      const projectsCount = Array.isArray(localKeys.projects) ? localKeys.projects.length : 0
      const todosCount = Array.isArray(localKeys.todos) ? localKeys.todos.length : 0
      const ideasCount = Array.isArray(localKeys.ideas) ? localKeys.ideas.length : 0
      const paidCount = Array.isArray(localKeys["journal-paid-services"]) ? localKeys["journal-paid-services"].length : 0
      apps[appId] = {
        appId,
        label,
        summary: `${projectsCount} projects, ${todosCount} todos, ${ideasCount} ideas, ${paidCount} paid services`,
        counts: { projects: projectsCount, todos: todosCount, ideas: ideasCount, paidServices: paidCount },
        localKeys,
      }
      continue
    }

    if (appId === "type-ag-tracker") {
      const localKeys: Record<string, any> = {}
      for (const k of AG_TRACKER_LOCAL_KEYS) {
        const parsed = readParsedLocal(userId, k)
        if (parsed !== null) localKeys[k] = clean(parsed)
      }
      const mainTracker = localKeys["slh-ag-account-tracker-v1"]
      const firstTab = Array.isArray(mainTracker?.trackers) ? mainTracker.trackers[0] : null
      const accountsCount = Array.isArray(firstTab?.rows) ? firstTab.rows.length : 0
      const historyCount = Array.isArray(localKeys["slh-ag-tracker-history"]) ? localKeys["slh-ag-tracker-history"].length : 0
      apps[appId] = {
        appId,
        label,
        summary: `${accountsCount} accounts, ${historyCount} history entries`,
        counts: { accounts: accountsCount, history: historyCount },
        localKeys,
      }
      continue
    }

    if (appId === "secure-database") {
      const [dbRes, recRes, repRes] = await Promise.all([
        supabase
          .from("secure_databases")
          .select("id, title, fields, color, display_settings, todo_settings, order_index, created_at")
          .eq("user_id", userId),
        supabase
          .from("database_records")
          .select("id, database_id, values, is_favorite, is_archived, created_at")
          .eq("user_id", userId),
        supabase
          .from("database_reports")
          .select("id, database_title, name, config, created_at")
          .eq("user_id", userId),
      ])
      const dbs = clean(dbRes.data || [])
      const recs = clean(recRes.data || [])
      const reps = clean(repRes.data || [])
      apps[appId] = {
        appId,
        label,
        summary: `${dbs.length} databases, ${recs.length} records, ${reps.length} reports`,
        counts: { databases: dbs.length, records: recs.length, reports: reps.length },
        supabaseTables: { secure_databases: dbs, database_records: recs, database_reports: reps },
      }
      continue
    }

    if (appId === "type-gdft") {
      const [exRes, gymRes, woRes] = await Promise.all([
        supabase
          .from("exercises")
          .select("id, name, category, muscle_group, equipment, notes, is_custom, created_at")
          .eq("user_id", userId),
        supabase.from("gyms").select("id, name, address, equipment, notes, created_at").eq("user_id", userId),
        supabase
          .from("scheduled_workouts")
          .select("id, title, scheduled_date, status, exercises, notes, created_at")
          .eq("user_id", userId),
      ])
      const exercises = clean(exRes.data || [])
      const gyms = clean(gymRes.data || [])
      const workouts = clean(woRes.data || [])
      apps[appId] = {
        appId,
        label,
        summary: `${exercises.length} custom exercises, ${gyms.length} gyms, ${workouts.length} workouts`,
        counts: { exercises: exercises.length, gyms: gyms.length, workouts: workouts.length },
        supabaseTables: { exercises, gyms, scheduled_workouts: workouts },
      }
      continue
    }

    if (appId === "type-social-security") {
      const ssVault = vaultRecords
        .filter((r) => r?.type === "social-security" || r?.category === "Social Security" || Boolean(r?.item_metadata?.ssKind))
        .map((r) => clean(sanitizeSSRecord(r, includeSSSensitive)))
      const supabaseTables: Record<string, any[]> = {}
      let docsCount = 0
      if (includeSSPaperwork) {
        const docRes = await supabase
          .from("ss_documents")
          .select("id, title, doc_type, related_to, issuer, doc_date, received_date, status, action_due, tags, notes, file_name, file_type, file_size, page_count, created_at")
          .eq("user_id", userId)
        supabaseTables.ss_documents = clean(docRes.data || [])
        docsCount = supabaseTables.ss_documents.length
      }
      const localKeys: Record<string, any> = {}
      const ssSet = readParsedLocal(userId, "slh_ss_settings_v1")
      if (ssSet !== null) localKeys["slh_ss_settings_v1"] = clean(ssSet)
      apps[appId] = {
        appId,
        label,
        summary: `${ssVault.length} records${includeSSPaperwork ? `, ${docsCount} paperwork items` : ""}`,
        counts: { records: ssVault.length, paperwork: docsCount },
        vaultRecords: ssVault,
        localKeys,
        supabaseTables,
      }
      continue
    }

    if (appId === "type-health-records") {
      const healthVault = clean(getRecordsForItem("type-health-records", vaultRecords))
      const [profRes, notesRes, qRes, letRes, refRes, issRes] = await Promise.all([
        supabase.from("health_profile").select("id, data, updated_at").eq("user_id", userId),
        supabase.from("health_notes").select("id, title, content, note_type, created_at").eq("user_id", userId),
        supabase.from("health_questions").select("id, question, status, priority, created_at").eq("user_id", userId),
        supabase.from("health_letters").select("id, title, direction, status, created_at").eq("user_id", userId),
        supabase.from("health_referrals").select("id, specialist, status, created_at").eq("user_id", userId),
        supabase.from("health_issues").select("id, name, status, notes, created_at").eq("user_id", userId),
      ])
      const supabaseTables = {
        health_profile: clean(profRes.data || []),
        health_notes: clean(notesRes.data || []),
        health_questions: clean(qRes.data || []),
        health_letters: clean(letRes.data || []),
        health_referrals: clean(refRes.data || []),
        health_issues: clean(issRes.data || []),
      }
      const localKeys: Record<string, any> = {}
      const vp = readParsedLocal(userId, "slh_vitals_profile_v1")
      if (vp !== null) localKeys["slh_vitals_profile_v1"] = clean(vp)
      const extraCount = Object.values(supabaseTables).reduce((s, arr) => s + arr.length, 0)
      apps[appId] = {
        appId,
        label,
        summary: `${healthVault.length} health records, ${extraCount} visit hub / issue items`,
        counts: { vaultRecords: healthVault.length, visitHubItems: extraCount },
        vaultRecords: healthVault,
        localKeys,
        supabaseTables,
      }
      continue
    }

    if (appId === "calendar") {
      const localKeys: Record<string, any> = {}
      for (const k of CALENDAR_LOCAL_KEYS) {
        const parsed = readParsedLocal(userId, k)
        if (parsed !== null) localKeys[k] = clean(parsed)
      }
      const [appSetRes, localEvRes] = await Promise.all([
        supabase
          .from("app_settings")
          .select("calendar_settings")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("calendar_local_events")
          .select("id, title, start_at, end_at, all_day, location, description, reminder_minutes, color, recurrence, created_at, updated_at")
          .eq("user_id", userId),
      ])
      const calSettings = appSetRes.data?.calendar_settings ? clean(appSetRes.data.calendar_settings) : null
      const localEvents = clean(localEvRes.data || [])
      const supabaseTables: Record<string, any[]> = {}
      if (calSettings) supabaseTables.app_settings_calendar = [calSettings]
      if (localEvents.length > 0) supabaseTables.calendar_local_events = localEvents
      apps[appId] = {
        appId,
        label,
        summary: `${localEvents.length} local event(s)${calSettings || Object.keys(localKeys).length > 0 ? " + calendar settings (OAuth tokens excluded)" : ""}`,
        counts: {
          localEvents: localEvents.length,
          settingsKeys: Object.keys(localKeys).length + (calSettings ? 1 : 0),
        },
        localKeys,
        supabaseTables,
      }
      continue
    }

    // Default path: Vault-backed Native/External apps
    const matched = clean(getRecordsForItem(appId, vaultRecords))
    apps[appId] = {
      appId,
      label,
      summary: `${matched.length} record${matched.length === 1 ? "" : "s"}`,
      counts: { records: matched.length },
      vaultRecords: matched,
    }
  }

  return {
    format: "slh-multi-app-backup-v2",
    exportedAt: new Date().toISOString(),
    appCount: Object.keys(apps).length,
    includeImages,
    apps,
  }
}

export interface RestoreSelectedOptions {
  userId: string
  backup: SlhMultiAppBackupV2
  selectedAppIds: string[]
  mode: "merge" | "replace"
  bulkAddItems?: (items: any[]) => Promise<any>
  deleteItem?: (id: string) => Promise<any>
  currentVaultRecords: any[]
}

/**
 * Folds legacy / merged child backup keys (e.g. type-vehicles, type-bills, type-assets,
 * type-clients, type-habits, security-audit, type-secure-notes, type-tasks) into their
 * canonical parent Dashboard apps so old backup files always restore cleanly.
 */
export function normalizeBackupAppsForRestore(backup: SlhMultiAppBackupV2): SlhMultiAppBackupV2 {
  const normalizedApps: Record<string, BackupAppPayload> = {}
  for (const [rawId, payload] of Object.entries(backup.apps || {})) {
    const targetId = resolveDashboardParentId(rawId)
    const targetLabel = (DASHBOARD_TILE_LABELS as Record<string, string>)[targetId] || payload.label || targetId
    const existing = normalizedApps[targetId]
    if (!existing) {
      normalizedApps[targetId] = {
        ...payload,
        appId: targetId,
        label: targetLabel,
        counts: { ...(payload.counts || {}) },
        vaultRecords: payload.vaultRecords ? [...payload.vaultRecords] : undefined,
        localKeys: payload.localKeys ? { ...payload.localKeys } : undefined,
        supabaseTables: payload.supabaseTables ? { ...payload.supabaseTables } : undefined,
      }
      continue
    }
    if (Array.isArray(payload.vaultRecords) && payload.vaultRecords.length > 0) {
      existing.vaultRecords = [...(existing.vaultRecords || []), ...payload.vaultRecords]
    }
    if (payload.localKeys) {
      existing.localKeys = { ...(existing.localKeys || {}), ...payload.localKeys }
    }
    if (payload.supabaseTables) {
      const nextTables: Record<string, any[]> = { ...(existing.supabaseTables || {}) }
      for (const [tbl, rows] of Object.entries(payload.supabaseTables)) {
        nextTables[tbl] = [...(nextTables[tbl] || []), ...(rows || [])]
      }
      existing.supabaseTables = nextTables
    }
    existing.summary = [existing.summary, payload.summary].filter(Boolean).join(" + ")
  }
  return { ...backup, apps: normalizedApps }
}

/**
 * Restores ONLY the chosen apps for the signed-in user.
 * Always saves a local safety snapshot before modifying anything.
 * Restored records always belong strictly to userId.
 */
export async function restoreSelectedApps(opts: RestoreSelectedOptions): Promise<{ restoredApps: string[]; totalItems: number }> {
  const { userId, mode, bulkAddItems, deleteItem, currentVaultRecords } = opts
  const backup = normalizeBackupAppsForRestore(opts.backup)
  const selectedAppIds = Array.from(new Set(opts.selectedAppIds.map((id) => resolveDashboardParentId(id))))
  const restoredApps: string[] = []
  let totalItems = 0

  // Safety copy of current local keys for selected apps before any write
  const snapStamp = new Date().toISOString().replace(/[:.]/g, "-")
  const saveLocalSafetyCopy = (baseKey: string) => {
    const existing = getUserLocalItem(userId, baseKey)
    if (existing !== null) {
      setUserLocalItem(userId, `pre_restore_${snapStamp}:${baseKey}`, existing)
    }
  }

  for (const appId of selectedAppIds) {
    const appPayload = backup.apps[appId]
    if (!appPayload) continue

    // 1. Restore localStorage keys (Journal, AG Tracker, Calendar settings, Health vitals profile, Security Audit criteria)
    if (appPayload.localKeys) {
      for (const [baseKey, val] of Object.entries(appPayload.localKeys)) {
        saveLocalSafetyCopy(baseKey)
        if (mode === "merge" && Array.isArray(val)) {
          const existing = readParsedLocal(userId, baseKey)
          if (Array.isArray(existing)) {
            const byId = new Map<string, any>()
            for (const item of existing) {
              if (item?.id) byId.set(String(item.id), item)
            }
            for (const item of val) {
              if (item?.id) byId.set(String(item.id), item)
              else byId.set(`imp-${Math.random().toString(36).slice(2)}`, item)
            }
            const merged = Array.from(byId.values())
            setUserLocalItem(userId, baseKey, JSON.stringify(merged))
            totalItems += val.length
            continue
          }
        }
        setUserLocalItem(userId, baseKey, typeof val === "string" ? val : JSON.stringify(val))
        totalItems += Array.isArray(val) ? val.length : 1
      }
    }

    // 2. Restore Vault-backed records strictly under signed-in userId
    if (Array.isArray(appPayload.vaultRecords) && appPayload.vaultRecords.length > 0 && bulkAddItems) {
      if (mode === "replace" && deleteItem) {
        const existingForApp =
          appId === "type-social-security"
            ? currentVaultRecords.filter((r) => r?.type === "social-security" || r?.category === "Social Security" || Boolean(r?.item_metadata?.ssKind))
            : getRecordsForItem(appId, currentVaultRecords)
        for (const oldRec of existingForApp) {
          if (oldRec?.id) await deleteItem(oldRec.id)
        }
      }

      const sanitized = appPayload.vaultRecords.map((item: any) => {
        const { id, user_id, created_at, updated_at, ...rest } = item
        void id
        void user_id
        void created_at
        void updated_at
        return rest
      })
      const chunkSize = 50
      for (let i = 0; i < sanitized.length; i += chunkSize) {
        await bulkAddItems(sanitized.slice(i, i + chunkSize))
      }
      totalItems += sanitized.length
    }

    // 3. Restore Calendar settings to app_settings if present
    if (appId === "calendar" && appPayload.supabaseTables?.app_settings_calendar?.[0]) {
      await supabase.from("app_settings").upsert(
        {
          user_id: userId,
          calendar_settings: appPayload.supabaseTables.app_settings_calendar[0],
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
      totalItems += 1
    }

    // 4. Restore dedicated Supabase tables strictly under signed-in userId (Sticky Notes, Contacts, ToDo, Folders)
    const upsertUserRows = async (table: string, rows?: any[]) => {
      if (!Array.isArray(rows) || rows.length === 0) return
      const payload = rows.map((row) => ({ ...row, user_id: userId }))
      for (let i = 0; i < payload.length; i += 50) {
        await supabase.from(table).upsert(payload.slice(i, i + 50), { onConflict: "id" })
      }
      totalItems += payload.length
    }
    if (appPayload.supabaseTables) {
      await upsertUserRows("folders", appPayload.supabaseTables.folders)
      await upsertUserRows("sticky_notebooks", appPayload.supabaseTables.sticky_notebooks)
      await upsertUserRows("sticky_sections", appPayload.supabaseTables.sticky_sections)
      await upsertUserRows("sticky_notes", appPayload.supabaseTables.sticky_notes)
      await upsertUserRows("contact_categories", appPayload.supabaseTables.contact_categories)
      await upsertUserRows("contacts", appPayload.supabaseTables.contacts)
      await upsertUserRows("todo_lists", appPayload.supabaseTables.todo_lists)
      await upsertUserRows("todo_tags", appPayload.supabaseTables.todo_tags)
      await upsertUserRows("todo_items", appPayload.supabaseTables.todo_items)
      await upsertUserRows("showcase_collections", appPayload.supabaseTables.showcase_collections)
      await upsertUserRows("showcase_items", appPayload.supabaseTables.showcase_items)
      await upsertUserRows("calendar_local_events", appPayload.supabaseTables.calendar_local_events)
      if (Array.isArray(appPayload.supabaseTables.showcase_settings) && appPayload.supabaseTables.showcase_settings.length > 0) {
        await supabase
          .from("showcase_settings")
          .upsert(appPayload.supabaseTables.showcase_settings, { onConflict: "page" })
      }
    }

    restoredApps.push(appPayload.label || appId)
  }

  return { restoredApps, totalItems }
}
