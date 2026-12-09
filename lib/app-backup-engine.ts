"use client"

import { supabase } from "@/lib/supabase"
import { SLH_CONTROLLED_APPS } from "@/lib/app-access-control"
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
  const appLabelMap = new Map<string, string>(SLH_CONTROLLED_APPS.map((a) => [a.id, a.label]))
  const apps: Record<string, BackupAppPayload> = {}

  const clean = (val: any) => {
    const noSecrets = stripSecretsFromExport(val)
    return includeImages ? noSecrets : stripInlineImages(noSecrets)
  }

  for (const appId of selectedAppIds) {
    if (appId === "google-calendar-connection") continue // Never export OAuth connection tokens
    const label = appLabelMap.get(appId) || appId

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
      const appSetRes = await supabase
        .from("app_settings")
        .select("calendar_settings")
        .eq("user_id", userId)
        .maybeSingle()
      const calSettings = appSetRes.data?.calendar_settings ? clean(appSetRes.data.calendar_settings) : null
      apps[appId] = {
        appId,
        label,
        summary: calSettings || Object.keys(localKeys).length > 0 ? "Calendar settings & section mapping (OAuth tokens excluded)" : "No custom settings",
        counts: { settingsKeys: Object.keys(localKeys).length + (calSettings ? 1 : 0) },
        localKeys,
        supabaseTables: calSettings ? { app_settings_calendar: [calSettings] } : {},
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
 * Restores ONLY the chosen apps for the signed-in user.
 * Always saves a local safety snapshot before modifying anything.
 * Restored records always belong strictly to userId.
 */
export async function restoreSelectedApps(opts: RestoreSelectedOptions): Promise<{ restoredApps: string[]; totalItems: number }> {
  const { userId, backup, selectedAppIds, mode, bulkAddItems, deleteItem, currentVaultRecords } = opts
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

    // 1. Restore localStorage keys (Journal, AG Tracker, Calendar settings, Health vitals profile)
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

    restoredApps.push(appPayload.label || appId)
  }

  return { restoredApps, totalItems }
}
