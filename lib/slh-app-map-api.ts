"use client"

import { supabase } from "@/lib/supabase"
import type { SlhAppMapLogEntry, SlhAppMapRecord } from "@/lib/slh-app-map"

// Minimal egress: explicit light columns for tree list; full detail fetched ONLY on drawer open.
const LIST_COLUMNS =
  "id, user_id, registry_id, parent_id, kind, name, route, icon, help_section, status, known_issues, todo, version, last_commit, retired, sort_order, updated_at"

const DETAIL_COLUMNS =
  "id, summary, features, files, tables, settings_help, notes, created_at, updated_at"

const FULL_EXPORT_COLUMNS =
  "id, user_id, registry_id, parent_id, kind, name, route, icon, help_section, status, summary, features, files, tables, settings_help, known_issues, todo, notes, version, last_commit, retired, sort_order, created_at, updated_at"

const LOG_COLUMNS = "id, user_id, record_id, entry_date, text, commit, created_at"

// In-memory cache ONLY (never stored in localStorage)
const adminCache = new Map<string, boolean>()
const listCache = new Map<string, SlhAppMapRecord[]>()
const detailCache = new Map<string, { detail: Partial<SlhAppMapRecord>; logs: SlhAppMapLogEntry[] }>()

export function resetSlhAppMapMemoryCache() {
  adminCache.clear()
  listCache.clear()
  detailCache.clear()
}

if (typeof window !== "undefined") {
  window.addEventListener("slh-user-changed", () => {
    resetSlhAppMapMemoryCache()
  })
}

/**
 * Checks server-side admin membership via SECURITY DEFINER RPC `is_slh_admin()`.
 * Never trusts client metadata or email claims.
 */
export async function checkIsSlhAdmin(userId?: string | null, force = false): Promise<boolean> {
  if (!userId) return false
  if (!force && adminCache.has(userId)) {
    return Boolean(adminCache.get(userId))
  }
  try {
    const { data, error } = await supabase.rpc("is_slh_app_admin")
    if (error) {
      // Fallback: check own row in app_admins (RLS allows SELECT own row only)
      const fb = await supabase
        .from("app_admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle()
      const isAdm = Boolean(!fb.error && fb.data?.user_id === userId)
      adminCache.set(userId, isAdm)
      return isAdm
    }
    const isAdm = data === true
    adminCache.set(userId, isAdm)
    return isAdm
  } catch {
    return false
  }
}

export async function fetchSlhAppMapList(
  userId: string,
  force = false
): Promise<{ ok: boolean; records: SlhAppMapRecord[]; missingTable?: boolean; error?: string }> {
  if (!force && listCache.has(userId)) {
    return { ok: true, records: listCache.get(userId)! }
  }
  const { data, error } = await supabase
    .from("slh_app_map")
    .select(LIST_COLUMNS)
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true })

  if (error) {
    const msg = error.message || "Could not load SLH App Map"
    const missingTable = /relation|table|schema cache/i.test(msg)
    return { ok: false, records: listCache.get(userId) || [], missingTable, error: msg }
  }

  const rows = (data || []).map((r: any) => ({
    ...r,
    detailLoaded: false,
  })) as SlhAppMapRecord[]
  listCache.set(userId, rows)
  return { ok: true, records: rows }
}

export async function fetchSlhAppMapDetail(
  userId: string,
  recordId: string,
  force = false
): Promise<{
  ok: boolean
  detail?: Partial<SlhAppMapRecord>
  logs: SlhAppMapLogEntry[]
  error?: string
}> {
  const cacheKey = `${userId}:${recordId}`
  if (!force && detailCache.has(cacheKey)) {
    const hit = detailCache.get(cacheKey)!
    return { ok: true, detail: hit.detail, logs: hit.logs }
  }

  const [detailRes, logRes] = await Promise.all([
    supabase
      .from("slh_app_map")
      .select(DETAIL_COLUMNS)
      .eq("user_id", userId)
      .eq("id", recordId)
      .maybeSingle(),
    supabase
      .from("slh_app_map_log")
      .select(LOG_COLUMNS)
      .eq("user_id", userId)
      .eq("record_id", recordId)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false }),
  ])

  if (detailRes.error) {
    return { ok: false, logs: [], error: detailRes.error.message }
  }
  const detail: Partial<SlhAppMapRecord> = {
    ...(detailRes.data || {}),
    features: Array.isArray(detailRes.data?.features) ? detailRes.data.features : [],
    files: Array.isArray(detailRes.data?.files) ? detailRes.data.files : [],
    tables: Array.isArray(detailRes.data?.tables) ? detailRes.data.tables : [],
    settings_help: Array.isArray(detailRes.data?.settings_help) ? detailRes.data.settings_help : [],
    detailLoaded: true,
  }
  const logs = (logRes.data || []) as SlhAppMapLogEntry[]
  detailCache.set(cacheKey, { detail, logs })
  return { ok: true, detail, logs }
}

export async function saveSlhAppMapRecord(
  userId: string,
  record: Partial<SlhAppMapRecord> & { id?: string }
): Promise<{ ok: boolean; record?: SlhAppMapRecord; error?: string }> {
  const nowIso = new Date().toISOString()
  if (record.id) {
    const { id, detailLoaded: _dl, user_id: _uid, ...rest } = record as any
    const { data, error } = await supabase
      .from("slh_app_map")
      .update({ ...rest, updated_at: nowIso })
      .eq("user_id", userId)
      .eq("id", id)
      .select(FULL_EXPORT_COLUMNS)
      .single()

    if (error) return { ok: false, error: error.message }
    const saved = { ...(data as any), detailLoaded: true } as SlhAppMapRecord
    const cur = listCache.get(userId) || []
    listCache.set(
      userId,
      cur.map((r) => (r.id === saved.id ? saved : r))
    )
    const ck = `${userId}:${saved.id}`
    const existingDetail = detailCache.get(ck)
    detailCache.set(ck, { detail: saved, logs: existingDetail?.logs || [] })
    return { ok: true, record: saved }
  }

  const { detailLoaded: _dl, ...rest } = record as any
  const { data, error } = await supabase
    .from("slh_app_map")
    .insert({ ...rest, user_id: userId, updated_at: nowIso })
    .select(FULL_EXPORT_COLUMNS)
    .single()

  if (error) return { ok: false, error: error.message }
  const saved = { ...(data as any), detailLoaded: true } as SlhAppMapRecord
  listCache.set(userId, [...(listCache.get(userId) || []), saved])
  return { ok: true, record: saved }
}

export async function deleteSlhAppMapRecord(
  userId: string,
  recordId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("slh_app_map")
    .delete()
    .eq("user_id", userId)
    .eq("id", recordId)
  if (error) return { ok: false, error: error.message }
  listCache.set(
    userId,
    (listCache.get(userId) || []).filter((r) => r.id !== recordId)
  )
  detailCache.delete(`${userId}:${recordId}`)
  return { ok: true }
}

/**
 * One batched write for registry sync (creates + parent linking + non-destructive updates).
 */
export async function applyBatchedRegistrySync(
  userId: string,
  creates: Array<Omit<SlhAppMapRecord, "id"> & { parent_registry_id: string | null }>,
  updates: Array<Partial<SlhAppMapRecord> & { id: string; registry_id: string | null }>,
  existingRecords: SlhAppMapRecord[]
): Promise<{ ok: boolean; error?: string }> {
  const nowIso = new Date().toISOString()

  // 1. Batch insert new records first (without parent_id yet for new children of new parents)
  let insertedRows: SlhAppMapRecord[] = []
  if (creates.length > 0) {
    const insertPayload = creates.map(({ parent_registry_id: _pr, detailLoaded: _dl, ...row }) => ({
      ...row,
      user_id: userId,
      updated_at: nowIso,
    }))
    const { data, error } = await supabase
      .from("slh_app_map")
      .upsert(insertPayload, { onConflict: "user_id,registry_id" })
      .select(LIST_COLUMNS)
    if (error) return { ok: false, error: error.message }
    insertedRows = (data || []) as SlhAppMapRecord[]
  }

  // Resolve parent_id links for newly created sub-apps in one batched upsert
  const idByReg = new Map<string, string>()
  for (const r of existingRecords) {
    if (r.registry_id) idByReg.set(r.registry_id, r.id)
  }
  for (const r of insertedRows) {
    if (r.registry_id) idByReg.set(r.registry_id, r.id)
  }

  const parentLinks: Array<{ id: string; parent_id: string; name: string; user_id: string; updated_at: string }> = []
  for (const c of creates) {
    if (!c.parent_registry_id || !c.registry_id) continue
    const childId = idByReg.get(c.registry_id)
    const parentId = idByReg.get(c.parent_registry_id)
    if (childId && parentId) {
      parentLinks.push({ id: childId, parent_id: parentId, name: c.name, user_id: userId, updated_at: nowIso })
    }
  }
  if (parentLinks.length > 0) {
    const { error } = await supabase.from("slh_app_map").upsert(parentLinks, { onConflict: "id" })
    if (error) return { ok: false, error: error.message }
  }

  // 2. Apply non-destructive updates in one batched upsert
  if (updates.length > 0) {
    const existingById = new Map(existingRecords.map((r) => [r.id, r]))
    const updatePayload = updates.map((u) => {
      const base = existingById.get(u.id)
      const { detailLoaded: _dl, ...rest } = u as any
      return {
        ...rest,
        id: u.id,
        user_id: userId,
        name: u.name ?? base?.name ?? "Untitled",
        updated_at: nowIso,
      }
    })
    const { error } = await supabase.from("slh_app_map").upsert(updatePayload, { onConflict: "id" })
    if (error) return { ok: false, error: error.message }
  }

  listCache.delete(userId)
  return { ok: true }
}

export async function batchUpdateAppMapRows(
  userId: string,
  rows: Array<Partial<SlhAppMapRecord> & { id: string; name: string }>
): Promise<{ ok: boolean; error?: string }> {
  if (rows.length === 0) return { ok: true }
  const nowIso = new Date().toISOString()
  const payload = rows.map((r) => ({
    ...r,
    user_id: userId,
    updated_at: nowIso,
  }))
  const { error } = await supabase.from("slh_app_map").upsert(payload, { onConflict: "id" })
  if (error) return { ok: false, error: error.message }
  listCache.delete(userId)
  for (const r of rows) {
    detailCache.delete(`${userId}:${r.id}`)
  }
  return { ok: true }
}

export async function addSlhAppMapLogEntry(
  userId: string,
  entry: { record_id: string; entry_date: string; text: string; commit?: string | null }
): Promise<{ ok: boolean; entry?: SlhAppMapLogEntry; error?: string }> {
  const { data, error } = await supabase
    .from("slh_app_map_log")
    .insert({
      user_id: userId,
      record_id: entry.record_id,
      entry_date: entry.entry_date,
      text: entry.text,
      commit: entry.commit || null,
    })
    .select(LOG_COLUMNS)
    .single()
  if (error) return { ok: false, error: error.message }
  const saved = data as SlhAppMapLogEntry
  const ck = `${userId}:${entry.record_id}`
  const hit = detailCache.get(ck)
  if (hit) {
    detailCache.set(ck, { detail: hit.detail, logs: [saved, ...hit.logs] })
  }
  return { ok: true, entry: saved }
}

export async function deleteSlhAppMapLogEntry(
  userId: string,
  recordId: string,
  logId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("slh_app_map_log")
    .delete()
    .eq("user_id", userId)
    .eq("id", logId)
  if (error) return { ok: false, error: error.message }
  const ck = `${userId}:${recordId}`
  const hit = detailCache.get(ck)
  if (hit) {
    detailCache.set(ck, { detail: hit.detail, logs: hit.logs.filter((l) => l.id !== logId) })
  }
  return { ok: true }
}

export async function fetchFullSlhAppMapForExport(
  userId: string
): Promise<{
  ok: boolean
  records: SlhAppMapRecord[]
  logsByRecordId: Record<string, SlhAppMapLogEntry[]>
  error?: string
}> {
  const [recRes, logRes] = await Promise.all([
    supabase
      .from("slh_app_map")
      .select(FULL_EXPORT_COLUMNS)
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("slh_app_map_log")
      .select(LOG_COLUMNS)
      .eq("user_id", userId)
      .order("entry_date", { ascending: false }),
  ])

  if (recRes.error) {
    return { ok: false, records: [], logsByRecordId: {}, error: recRes.error.message }
  }
  const logsByRecordId: Record<string, SlhAppMapLogEntry[]> = {}
  for (const l of (logRes.data || []) as SlhAppMapLogEntry[]) {
    if (!logsByRecordId[l.record_id]) logsByRecordId[l.record_id] = []
    logsByRecordId[l.record_id].push(l)
  }
  return {
    ok: true,
    records: (recRes.data || []) as SlhAppMapRecord[],
    logsByRecordId,
  }
}
