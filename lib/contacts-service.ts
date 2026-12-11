import { supabase } from "./supabase"
import {
  buildDisplayName,
  buildSearchText,
  mergeBirthdayNoYearIntoOtherDates,
  mergeContactDrafts,
  normalizeDigits,
  normalizeEmail,
  type ContactCategory,
  type ContactDraft,
  type ContactFull,
  type ContactImportBatchSummary,
  type ContactListItem,
  type ContactSortBy,
  type ContactType,
  type LabeledValue,
} from "./contacts-types"
import type { ImportFormat } from "./contacts-io"

// Light list columns WITHOUT photo_thumb (loaded once per session in batches; photos load lazily for visible rows)
export const LIGHT_CONTACT_NO_PHOTO_COLS = [
  "id",
  "user_id",
  "contact_type",
  "display_name",
  "first_name",
  "last_name",
  "company",
  "job_title",
  "primary_phone",
  "primary_email",
  "is_favorite",
  "category_ids",
  "birthday",
  "other_dates",
  "addresses",
  "deleted_at",
  "import_batch_id",
  "created_at",
  "updated_at",
  "search_text",
].join(",")

export interface ContactLightIndexItem extends ContactListItem {
  has_address: boolean
  has_birthday: boolean
  search_text: string
}

// Explicit column projections — NEVER select * (low Supabase egress)
export const LIGHT_CONTACT_COLS = [
  "id",
  "user_id",
  "contact_type",
  "display_name",
  "first_name",
  "last_name",
  "company",
  "job_title",
  "primary_phone",
  "primary_email",
  "photo_thumb",
  "is_favorite",
  "category_ids",
  "deleted_at",
  "import_batch_id",
  "created_at",
  "updated_at",
].join(",")

export const FULL_CONTACT_COLS = [
  LIGHT_CONTACT_COLS,
  "prefix",
  "middle_name",
  "suffix",
  "phonetic_first",
  "phonetic_middle",
  "phonetic_last",
  "nickname",
  "file_as",
  "department",
  "phones",
  "emails",
  "addresses",
  "websites",
  "birthday",
  "other_dates",
  "relationships",
  "custom_fields",
  "notes",
].join(",")

// NEVER includes merged_snapshots — only fetched when inspecting/undoing a specific batch
const BATCH_SUMMARY_COLS =
  "id,source_format,file_name,added_count,merged_count,skipped_count,undone_at,created_at"

export const CONTACTS_COUNT_CHANGED_EVENT = "slh:contacts-count-changed"

export function notifyContactsCountChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CONTACTS_COUNT_CHANGED_EVENT))
  }
}

interface SortIndexRow {
  id: string
  display_name: string
  first_name: string | null
  last_name: string | null
  company: string | null
  category_ids: string[]
}

// In-memory session caches scoped by userId
const detailCache = new Map<string, ContactFull>()
const photoCache = new Map<string, string | null>()
const categoriesCache = new Map<string, ContactCategory[]>()
const sortIndexCache = new Map<string, SortIndexRow[]>()
const allContactsCache = new Map<string, ContactLightIndexItem[]>()
const activeCountCache = new Map<string, number>()

export function invalidateContactsListCaches(userId?: string) {
  if (!userId) {
    sortIndexCache.clear()
    allContactsCache.clear()
    activeCountCache.clear()
    return
  }
  activeCountCache.delete(userId)
  const prefix = `${userId}:`
  for (const k of Array.from(sortIndexCache.keys())) {
    if (k.startsWith(prefix)) sortIndexCache.delete(k)
  }
  for (const k of Array.from(allContactsCache.keys())) {
    if (k.startsWith(prefix)) allContactsCache.delete(k)
  }
}

export function clearContactsCaches(userId?: string) {
  if (!userId) {
    detailCache.clear()
    photoCache.clear()
    categoriesCache.clear()
    sortIndexCache.clear()
    allContactsCache.clear()
    activeCountCache.clear()
    return
  }
  categoriesCache.delete(userId)
  activeCountCache.delete(userId)
  const prefix = `${userId}:`
  for (const k of Array.from(detailCache.keys())) {
    if (k.startsWith(prefix)) detailCache.delete(k)
  }
  for (const k of Array.from(photoCache.keys())) {
    if (k.startsWith(prefix)) photoCache.delete(k)
  }
  for (const k of Array.from(sortIndexCache.keys())) {
    if (k.startsWith(prefix)) sortIndexCache.delete(k)
  }
  for (const k of Array.from(allContactsCache.keys())) {
    if (k.startsWith(prefix)) allContactsCache.delete(k)
  }
}

/**
 * Loads ALL active (or trashed) contacts' light list fields (NO photo_thumb, NO notes/JSON blobs)
 * in batches of 1,000, ONCE per session, and caches them in memory.
 */
export async function listAllContactsLight(
  userId: string,
  trashOnly = false,
  force = false
): Promise<ContactLightIndexItem[]> {
  if (!userId) return []
  const cacheKey = `${userId}:${trashOnly ? "trash" : "active"}`
  if (!force && allContactsCache.has(cacheKey)) {
    return allContactsCache.get(cacheKey)!
  }

  const out: ContactLightIndexItem[] = []
  let offset = 0
  const chunkSize = 1000
  while (true) {
    let q = supabase
      .from("contacts")
      .select(LIGHT_CONTACT_NO_PHOTO_COLS)
      .eq("user_id", userId)
    q = trashOnly ? q.not("deleted_at", "is", null) : q.is("deleted_at", null)
    const { data, error } = await q.range(offset, offset + chunkSize - 1)
    if (error) throw new Error(error.message)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = (data || []) as any[]
    for (const r of rows) {
      const otherDates = Array.isArray(r.other_dates) ? r.other_dates : []
      const hasNoYearBday = otherDates.some(
        (d: { label?: string; value?: string }) => d?.label === "__birthday_no_year__" && Boolean(d?.value)
      )
      const addresses = Array.isArray(r.addresses) ? r.addresses : []
      out.push({
        id: r.id,
        user_id: r.user_id,
        contact_type: r.contact_type,
        display_name: r.display_name,
        first_name: r.first_name,
        last_name: r.last_name,
        company: r.company,
        job_title: r.job_title,
        primary_phone: r.primary_phone,
        primary_email: r.primary_email,
        photo_thumb: photoCache.get(`${userId}:${r.id}`) ?? null,
        is_favorite: Boolean(r.is_favorite),
        category_ids: Array.isArray(r.category_ids) ? r.category_ids : [],
        deleted_at: r.deleted_at,
        import_batch_id: r.import_batch_id,
        created_at: r.created_at,
        updated_at: r.updated_at,
        has_address: addresses.length > 0,
        has_birthday: Boolean(r.birthday) || hasNoYearBday,
        search_text: String(r.search_text || "").toLowerCase(),
      })
    }

    if (rows.length < chunkSize) break
    offset += chunkSize
  }

  allContactsCache.set(cacheKey, out)
  if (!trashOnly) activeCountCache.set(userId, out.length)
  return out
}

/**
 * Lazily fetches photo_thumb ONLY for visible contact IDs not yet in photoCache.
 * Caches null too so contacts without photos are never re-queried.
 */
export async function fetchContactPhotosBatch(
  userId: string,
  ids: string[]
): Promise<Record<string, string | null>> {
  const result: Record<string, string | null> = {}
  const missing: string[] = []
  for (const id of ids) {
    const key = `${userId}:${id}`
    if (photoCache.has(key)) {
      result[id] = photoCache.get(key) ?? null
    } else {
      missing.push(id)
    }
  }
  if (missing.length === 0) return result

  const { data, error } = await supabase
    .from("contacts")
    .select("id,photo_thumb")
    .eq("user_id", userId)
    .in("id", missing)

  if (error) return result
  const returned = new Map<string, string | null>()
  for (const r of (data || []) as { id: string; photo_thumb: string | null }[]) {
    returned.set(r.id, r.photo_thumb ?? null)
  }
  for (const id of missing) {
    const val = returned.get(id) ?? null
    photoCache.set(`${userId}:${id}`, val)
    result[id] = val
  }
  return result
}

/**
 * Lightweight count-only HEAD query for active (non-trashed) contacts.
 * Zero row egress; cached per user session and refreshed on mutations.
 */
export async function getActiveContactsCount(userId: string, force = false): Promise<number> {
  if (!userId) return 0
  if (!force && activeCountCache.has(userId)) {
    return activeCountCache.get(userId)!
  }
  const { count, error } = await supabase
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("deleted_at", null)
  if (error) return activeCountCache.get(userId) ?? 0
  const n = count ?? 0
  activeCountCache.set(userId, n)
  return n
}

const STARTS_WITH_LETTER = /^[a-zA-Z\u00C0-\u024F]/

/**
 * Computes the effective alphabetical sort key for a contact without altering stored data.
 * Fixes imported rows where first_name contains digits/symbols (e.g. phone number in First Name
 * while Prefix/Display Name starts with a letter like "Effrin Melendez (Reyes)").
 */
export function getEffectiveContactSortKey(
  row: { display_name?: string | null; first_name?: string | null; last_name?: string | null; company?: string | null },
  sortBy: "first_name" | "last_name" | "company"
): string {
  const dn = (row.display_name || "").trim()
  const fn = (row.first_name || "").trim()
  const ln = (row.last_name || "").trim()
  const co = (row.company || "").trim()

  if (sortBy === "first_name") {
    if (fn && STARTS_WITH_LETTER.test(fn)) return fn
    if (dn && STARTS_WITH_LETTER.test(dn)) return dn
    return fn || dn
  }
  if (sortBy === "last_name") {
    if (ln && STARTS_WITH_LETTER.test(ln)) return ln
    if (ln) return ln
    if (fn && STARTS_WITH_LETTER.test(fn)) return fn
    if (dn && STARTS_WITH_LETTER.test(dn)) return dn
    return fn || dn
  }
  // company: contacts with a company sort by company; blank company falls back cleanly
  return co
}

export function getAZLetterFromKey(raw: string): string {
  const s = raw.trim()
  if (!s) return "#"
  const base = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").charAt(0).toUpperCase()
  return base >= "A" && base <= "Z" ? base : "#"
}

export function getCachedContactPhoto(userId: string, contactId: string): string | null | undefined {
  return photoCache.get(`${userId}:${contactId}`)
}

function cachePhotosFromList(userId: string, items: ContactListItem[]) {
  for (const item of items) {
    photoCache.set(`${userId}:${item.id}`, item.photo_thumb ?? null)
  }
}

function buildPayloadFromDraft(
  userId: string,
  draft: ContactDraft,
  categoryMap: Map<string, string>,
  importBatchId?: string | null
) {
  const phones = (draft.phones || []).filter((p) => p && String(p.value || "").trim())
  const emails = (draft.emails || []).filter((e) => e && String(e.value || "").trim())
  const addresses = (draft.addresses || []).filter(
    (a) => a && (a.street || a.street2 || a.city || a.state || a.postalCode || a.country)
  )
  const websites = (draft.websites || []).filter((w) => w && String(w.value || "").trim())
  const relationships = (draft.relationships || []).filter((r) => r && String(r.value || "").trim())
  const custom_fields = (draft.custom_fields || []).filter((c) => c && (c.label || c.value))
  const other_dates = mergeBirthdayNoYearIntoOtherDates(
    draft.other_dates,
    draft.birthday ? null : draft.birthday_no_year
  )
  const catIds = Array.from(new Set((draft.category_ids || []).filter(Boolean)))
  const catNames = catIds.map((id) => categoryMap.get(id) || "").filter(Boolean)

  const display_name = buildDisplayName(draft)
  const search_text = buildSearchText(
    {
      ...draft,
      phones,
      emails,
      addresses,
      websites,
      other_dates,
      relationships,
      custom_fields,
    },
    catNames
  )

  const payload: Record<string, unknown> = {
    user_id: userId,
    contact_type: draft.contact_type === "business" ? "business" : "personal",
    display_name,
    prefix: draft.prefix?.trim() || null,
    first_name: draft.first_name?.trim() || null,
    middle_name: draft.middle_name?.trim() || null,
    last_name: draft.last_name?.trim() || null,
    suffix: draft.suffix?.trim() || null,
    phonetic_first: draft.phonetic_first?.trim() || null,
    phonetic_middle: draft.phonetic_middle?.trim() || null,
    phonetic_last: draft.phonetic_last?.trim() || null,
    nickname: draft.nickname?.trim() || null,
    file_as: draft.file_as?.trim() || null,
    company: draft.company?.trim() || null,
    job_title: draft.job_title?.trim() || null,
    department: draft.department?.trim() || null,
    photo_thumb: draft.photo_thumb || null,
    primary_phone: phones[0]?.value?.trim() || null,
    primary_email: emails[0]?.value?.trim() || null,
    phones,
    emails,
    addresses,
    websites,
    birthday: draft.birthday && /^\d{4}-\d{2}-\d{2}$/.test(draft.birthday) ? draft.birthday : null,
    other_dates,
    relationships,
    custom_fields,
    notes: draft.notes ? String(draft.notes) : null,
    category_ids: catIds,
    is_favorite: Boolean(draft.is_favorite),
    search_text,
    updated_at: new Date().toISOString(),
  }

  if (importBatchId !== undefined) {
    payload.import_batch_id = importBatchId
  }
  return payload
}

// --- CATEGORIES ---

export async function listCategories(userId: string, force = false): Promise<ContactCategory[]> {
  if (!force && categoriesCache.has(userId)) {
    return categoriesCache.get(userId)!
  }
  const { data, error } = await supabase
    .from("contact_categories")
    .select("id,user_id,name,color,created_at,updated_at")
    .eq("user_id", userId)
    .order("name", { ascending: true })

  if (error) throw new Error(error.message)
  const list = (data || []) as ContactCategory[]
  categoriesCache.set(userId, list)
  return list
}

export async function createCategory(userId: string, name: string, color?: string | null): Promise<ContactCategory> {
  const clean = name.trim()
  if (!clean) throw new Error("Category name is required.")
  const { data, error } = await supabase
    .from("contact_categories")
    .insert({ user_id: userId, name: clean, color: color || null })
    .select("id,user_id,name,color,created_at,updated_at")
    .single()

  if (error) throw new Error(error.message)
  categoriesCache.delete(userId)
  return data as ContactCategory
}

export async function renameCategory(userId: string, categoryId: string, newName: string): Promise<ContactCategory> {
  const clean = newName.trim()
  if (!clean) throw new Error("Category name is required.")
  const { data, error } = await supabase
    .from("contact_categories")
    .update({ name: clean, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", categoryId)
    .select("id,user_id,name,color,created_at,updated_at")
    .single()

  if (error) throw new Error(error.message)
  categoriesCache.delete(userId)
  return data as ContactCategory
}

/**
 * Deletes a category WITHOUT deleting any contacts.
 * Strips the category UUID from every contact's category_ids first.
 */
export async function deleteCategory(userId: string, categoryId: string): Promise<void> {
  const { data: affected, error: fetchErr } = await supabase
    .from("contacts")
    .select("id,category_ids")
    .eq("user_id", userId)
    .contains("category_ids", [categoryId])

  if (fetchErr) throw new Error(fetchErr.message)

  for (const row of affected || []) {
    const nextIds = (Array.isArray(row.category_ids) ? row.category_ids : []).filter(
      (id: string) => id !== categoryId
    )
    const { error: updErr } = await supabase
      .from("contacts")
      .update({ category_ids: nextIds, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", row.id)
    if (updErr) throw new Error(updErr.message)
    detailCache.delete(`${userId}:${row.id}`)
  }

  const { error: delErr } = await supabase
    .from("contact_categories")
    .delete()
    .eq("user_id", userId)
    .eq("id", categoryId)

  if (delErr) throw new Error(delErr.message)
  categoriesCache.delete(userId)
  invalidateContactsListCaches(userId)
}

// --- PAGINATED LIST, SEARCH & SORT ACROSS ALL CONTACTS ---

export interface ListContactsOptions {
  page: number
  pageSize?: number
  /** Optional 0-based start offset (overrides page when set; used for A-Z letter jumps). */
  offset?: number
  search?: string
  sortBy: ContactSortBy
  sortDir: "asc" | "desc"
  typeFilter?: "all" | ContactType
  categoryId?: "all" | "uncategorized" | string
  favoritesOnly?: boolean
  hasPhone?: boolean
  hasEmail?: boolean
  hasAddress?: boolean
  hasBirthday?: boolean
  trashOnly?: boolean
  categories?: ContactCategory[]
}

export interface AZJumpIndex {
  availableLetters: string[]
  letterToPage: Record<string, { page: number; firstId: string }>
  letterToOffset: Record<string, number>
}

export interface ListContactsResult {
  items: ContactListItem[]
  totalCount: number
  page: number
  pageSize: number
  azIndex?: AZJumpIndex
}

function buildFilterCacheKey(userId: string, opts: ListContactsOptions): string {
  return [
    userId,
    opts.trashOnly ? "trash" : "active",
    opts.typeFilter || "all",
    opts.categoryId || "all",
    opts.favoritesOnly ? "fav" : "",
    opts.hasPhone ? "ph" : "",
    opts.hasEmail ? "em" : "",
    opts.hasAddress ? "ad" : "",
    opts.hasBirthday ? "bd" : "",
    (opts.search || "").trim().toLowerCase(),
  ].join("|")
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyListFilters(query: any, userId: string, opts: ListContactsOptions) {
  let q = query.eq("user_id", userId)
  if (opts.trashOnly) {
    q = q.not("deleted_at", "is", null)
  } else {
    q = q.is("deleted_at", null)
  }

  if (opts.typeFilter && opts.typeFilter !== "all") {
    q = q.eq("contact_type", opts.typeFilter)
  }
  if (opts.favoritesOnly) {
    q = q.eq("is_favorite", true)
  }
  if (opts.hasPhone) {
    q = q.not("primary_phone", "is", null)
  }
  if (opts.hasEmail) {
    q = q.not("primary_email", "is", null)
  }
  if (opts.hasAddress) {
    q = q.neq("addresses", "[]")
  }
  if (opts.hasBirthday) {
    q = q.or('birthday.not.is.null,other_dates.cs.[{"label":"__birthday_no_year__"}]')
  }
  if (opts.categoryId && opts.categoryId !== "all") {
    if (opts.categoryId === "uncategorized") {
      q = q.eq("category_ids", "{}")
    } else {
      q = q.contains("category_ids", [opts.categoryId])
    }
  }
  const term = (opts.search || "").trim().toLowerCase()
  if (term) {
    // Escape % and _ so user searches stay literal
    const safe = term.replace(/[%_]/g, "\\$&")
    q = q.ilike("search_text", `%${safe}%`)
  }
  return q
}

async function getCachedSortIndex(userId: string, opts: ListContactsOptions): Promise<SortIndexRow[]> {
  const key = buildFilterCacheKey(userId, opts)
  const cached = sortIndexCache.get(key)
  if (cached) return cached

  const rows: SortIndexRow[] = []
  let offset = 0
  const chunkSize = 1000
  while (true) {
    let q = applyListFilters(
      supabase.from("contacts").select("id,display_name,first_name,last_name,company,category_ids"),
      userId,
      opts
    )
    q = q.range(offset, offset + chunkSize - 1)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    const batch = (data || []) as SortIndexRow[]
    rows.push(...batch)
    if (batch.length < chunkSize) break
    offset += chunkSize
  }
  sortIndexCache.set(key, rows)
  return rows
}

export async function listContactsPage(
  userId: string,
  opts: ListContactsOptions
): Promise<ListContactsResult> {
  const pageSize = Math.max(1, opts.pageSize ?? 50)
  const page = Math.max(1, opts.page)
  const from = opts.offset !== undefined ? Math.max(0, opts.offset) : (page - 1) * pageSize
  const to = from + pageSize - 1
  const ascending = opts.sortDir === "asc"

  // Indexed sorts (first_name, last_name, company, category):
  // Uses lightweight 6-column cached index for accurate case-insensitive sorting across ALL
  // contacts (fixing digit-in-first_name rows like "Effrin") AND powering the full-dataset A-Z bar.
  if (
    opts.sortBy === "first_name" ||
    opts.sortBy === "last_name" ||
    opts.sortBy === "company" ||
    opts.sortBy === "category"
  ) {
    const rawRows = await getCachedSortIndex(userId, opts)
    const sorted = [...rawRows]

    if (opts.sortBy === "category") {
      const cats = opts.categories ?? (await listCategories(userId))
      const catNameById = new Map(cats.map((c) => [c.id, c.name.toLowerCase()]))
      const getPrimaryCatKey = (ids: string[]) => {
        const names = (ids || [])
          .map((id) => catNameById.get(id))
          .filter((n): n is string => Boolean(n))
          .sort()
        return names[0] || "\uffff"
      }
      sorted.sort((a, b) => {
        const ca = getPrimaryCatKey(a.category_ids)
        const cb = getPrimaryCatKey(b.category_ids)
        const cmp = ca.localeCompare(cb, undefined, { sensitivity: "base" })
        if (cmp !== 0) return ascending ? cmp : -cmp
        return (a.display_name || "").localeCompare(b.display_name || "", undefined, {
          sensitivity: "base",
        })
      })
    } else {
      const sortMode = opts.sortBy
      sorted.sort((a, b) => {
        const ka = getEffectiveContactSortKey(a, sortMode)
        const kb = getEffectiveContactSortKey(b, sortMode)
        // Always push completely blank keys to the bottom (especially for Company sort)
        if (!ka && !kb) {
          return (a.display_name || "").localeCompare(b.display_name || "", undefined, {
            sensitivity: "base",
          })
        }
        if (!ka) return 1
        if (!kb) return -1
        const cmp = ka.localeCompare(kb, undefined, { sensitivity: "base" })
        if (cmp !== 0) return ascending ? cmp : -cmp
        return (a.display_name || "").localeCompare(b.display_name || "", undefined, {
          sensitivity: "base",
        })
      })
    }

    // Build A-Z jump index for first_name, last_name, company sorts (hidden on category)
    let azIndex: AZJumpIndex | undefined
    if (opts.sortBy !== "category") {
      const letterToPage: Record<string, { page: number; firstId: string }> = {}
      const letterToOffset: Record<string, number> = {}
      const sortMode = opts.sortBy
      sorted.forEach((row, idx) => {
        const key = getEffectiveContactSortKey(row, sortMode)
        const letter = getAZLetterFromKey(key)
        if (letterToOffset[letter] === undefined) {
          letterToOffset[letter] = idx
          letterToPage[letter] = {
            page: Math.floor(idx / pageSize) + 1,
            firstId: row.id,
          }
        }
      })
      azIndex = {
        availableLetters: Object.keys(letterToOffset),
        letterToPage,
        letterToOffset,
      }
    }

    const totalCount = sorted.length
    const pageIds = sorted.slice(from, to + 1).map((r) => r.id)
    if (pageIds.length === 0) {
      return { items: [], totalCount, page, pageSize, azIndex }
    }

    const { data, error } = await supabase
      .from("contacts")
      .select(LIGHT_CONTACT_COLS)
      .eq("user_id", userId)
      .in("id", pageIds)

    if (error) throw new Error(error.message)
    const byId = new Map(((data || []) as unknown as ContactListItem[]).map((r) => [r.id, r]))
    const ordered = pageIds
      .map((id) => byId.get(id))
      .filter((r): r is ContactListItem => Boolean(r))
    cachePhotosFromList(userId, ordered)
    return { items: ordered, totalCount, page, pageSize, azIndex }
  }

  // Date sorts (created_at, updated_at) — direct Postgres pagination
  let query = applyListFilters(
    supabase.from("contacts").select(LIGHT_CONTACT_COLS, { count: "exact" }),
    userId,
    opts
  )

  if (opts.sortBy === "created_at") {
    query = query.order("created_at", { ascending })
  } else {
    query = query.order("updated_at", { ascending })
  }

  const { data, count, error } = await query.range(from, to)
  if (error) throw new Error(error.message)
  const items = (data || []) as unknown as ContactListItem[]
  cachePhotosFromList(userId, items)
  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  }
}

export async function getTrashCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
  if (error) return 0
  return count ?? 0
}

// --- SINGLE CONTACT CRUD (ON-DEMAND FULL DETAILS + SESSION CACHE) ---

export async function getContactDetail(
  userId: string,
  contactId: string,
  force = false
): Promise<ContactFull | null> {
  const key = `${userId}:${contactId}`
  if (!force && detailCache.has(key)) {
    return detailCache.get(key)!
  }
  const { data, error } = await supabase
    .from("contacts")
    .select(FULL_CONTACT_COLS)
    .eq("user_id", userId)
    .eq("id", contactId)
    .single()

  if (error) {
    if (error.code === "PGRST116") return null
    throw new Error(error.message)
  }
  const full = data as unknown as ContactFull
  detailCache.set(key, full)
  photoCache.set(key, full.photo_thumb ?? null)
  return full
}

export async function createContact(
  userId: string,
  draft: ContactDraft,
  categories?: ContactCategory[]
): Promise<ContactFull> {
  const cats = categories ?? (await listCategories(userId))
  const catMap = new Map(cats.map((c) => [c.id, c.name]))
  const payload = buildPayloadFromDraft(userId, draft, catMap)

  const { data, error } = await supabase
    .from("contacts")
    .insert(payload)
    .select(FULL_CONTACT_COLS)
    .single()

  if (error) throw new Error(error.message)
  const full = data as unknown as ContactFull
  detailCache.set(`${userId}:${full.id}`, full)
  photoCache.set(`${userId}:${full.id}`, full.photo_thumb ?? null)
  invalidateContactsListCaches(userId)
  notifyContactsCountChanged()
  return full
}

export async function updateContact(
  userId: string,
  contactId: string,
  draft: ContactDraft,
  categories?: ContactCategory[]
): Promise<ContactFull> {
  const cats = categories ?? (await listCategories(userId))
  const catMap = new Map(cats.map((c) => [c.id, c.name]))
  const payload = buildPayloadFromDraft(userId, draft, catMap)

  const { data, error } = await supabase
    .from("contacts")
    .update(payload)
    .eq("user_id", userId)
    .eq("id", contactId)
    .select(FULL_CONTACT_COLS)
    .single()

  if (error) throw new Error(error.message)
  const full = data as unknown as ContactFull
  detailCache.set(`${userId}:${full.id}`, full)
  photoCache.set(`${userId}:${full.id}`, full.photo_thumb ?? null)
  invalidateContactsListCaches(userId)
  return full
}

export async function toggleFavorite(
  userId: string,
  contactId: string,
  isFavorite: boolean
): Promise<void> {
  const { error } = await supabase
    .from("contacts")
    .update({ is_favorite: isFavorite, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", contactId)

  if (error) throw new Error(error.message)
  const cached = detailCache.get(`${userId}:${contactId}`)
  if (cached) cached.is_favorite = isFavorite
  invalidateContactsListCaches(userId)
}

// --- BULK ACTIONS & TRASH (30-DAY RETENTION) ---

export async function bulkFavorite(
  userId: string,
  contactIds: string[],
  isFavorite: boolean
): Promise<void> {
  if (contactIds.length === 0) return
  const { error } = await supabase
    .from("contacts")
    .update({ is_favorite: isFavorite, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .in("id", contactIds)
  if (error) throw new Error(error.message)
  for (const id of contactIds) detailCache.delete(`${userId}:${id}`)
  invalidateContactsListCaches(userId)
}

export async function bulkCategorize(
  userId: string,
  contactIds: string[],
  categoryId: string,
  mode: "add" | "remove"
): Promise<void> {
  if (contactIds.length === 0) return
  const { data, error } = await supabase
    .from("contacts")
    .select("id,category_ids")
    .eq("user_id", userId)
    .in("id", contactIds)
  if (error) throw new Error(error.message)

  for (const row of data || []) {
    const current = Array.isArray(row.category_ids) ? (row.category_ids as string[]) : []
    const next =
      mode === "add"
        ? Array.from(new Set([...current, categoryId]))
        : current.filter((c) => c !== categoryId)
    const { error: uErr } = await supabase
      .from("contacts")
      .update({ category_ids: next, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", row.id)
    if (uErr) throw new Error(uErr.message)
    detailCache.delete(`${userId}:${row.id}`)
  }
  invalidateContactsListCaches(userId)
}

export async function softDeleteContacts(userId: string, contactIds: string[]): Promise<void> {
  if (contactIds.length === 0) return
  const now = new Date().toISOString()
  const { error } = await supabase
    .from("contacts")
    .update({ deleted_at: now, updated_at: now })
    .eq("user_id", userId)
    .in("id", contactIds)
  if (error) throw new Error(error.message)
  for (const id of contactIds) detailCache.delete(`${userId}:${id}`)
  invalidateContactsListCaches(userId)
  notifyContactsCountChanged()
}

export async function restoreContacts(userId: string, contactIds: string[]): Promise<void> {
  if (contactIds.length === 0) return
  const { error } = await supabase
    .from("contacts")
    .update({ deleted_at: null, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .in("id", contactIds)
  if (error) throw new Error(error.message)
  for (const id of contactIds) detailCache.delete(`${userId}:${id}`)
  invalidateContactsListCaches(userId)
  notifyContactsCountChanged()
}

export async function permanentDeleteContacts(userId: string, contactIds: string[]): Promise<void> {
  if (contactIds.length === 0) return
  const { error } = await supabase
    .from("contacts")
    .delete()
    .eq("user_id", userId)
    .in("id", contactIds)
  if (error) throw new Error(error.message)
  for (const id of contactIds) {
    detailCache.delete(`${userId}:${id}`)
    photoCache.delete(`${userId}:${id}`)
  }
  invalidateContactsListCaches(userId)
  notifyContactsCountChanged()
}

export async function pruneExpiredTrash(userId: string): Promise<number> {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabase
    .from("contacts")
    .delete()
    .eq("user_id", userId)
    .lt("deleted_at", cutoff)
    .select("id")
  if (error) return 0
  const n = (data || []).length
  if (n > 0) invalidateContactsListCaches(userId)
  return n
}

export async function emptyTrash(userId: string): Promise<void> {
  const { error } = await supabase
    .from("contacts")
    .delete()
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
  if (error) throw new Error(error.message)
  clearContactsCaches(userId)
  notifyContactsCountChanged()
}

// --- DUPLICATE FINDER & MERGE (MOVES EXTRA COPY TO TRASH, NEVER PERMANENT DELETE) ---

export interface DuplicateGroup {
  key: string
  reason: string
  contacts: ContactListItem[]
}

export async function findDuplicateGroups(userId: string): Promise<DuplicateGroup[]> {
  const rows: ContactListItem[] = []
  let offset = 0
  const chunkSize = 1000
  while (true) {
    const { data, error } = await supabase
      .from("contacts")
      .select(LIGHT_CONTACT_COLS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .range(offset, offset + chunkSize - 1)
    if (error) throw new Error(error.message)
    const batch = (data || []) as unknown as ContactListItem[]
    rows.push(...batch)
    if (batch.length < chunkSize) break
    offset += chunkSize
  }

  const buckets = new Map<string, { reason: string; items: ContactListItem[] }>()
  const addBucket = (key: string, reason: string, item: ContactListItem) => {
    const existing = buckets.get(key)
    if (existing) {
      if (!existing.items.some((x) => x.id === item.id)) existing.items.push(item)
    } else {
      buckets.set(key, { reason, items: [item] })
    }
  }

  for (const r of rows) {
    const email = normalizeEmail(r.primary_email)
    if (email) addBucket(`email:${email}`, `Same email (${email})`, r)

    const phoneDigits = normalizeDigits(r.primary_phone)
    if (phoneDigits.length >= 7) {
      addBucket(`phone:${phoneDigits.slice(-10)}`, `Same phone (${r.primary_phone})`, r)
    }

    const nameKey = (r.display_name || "").trim().toLowerCase()
    if (nameKey && nameKey !== "unnamed contact" && nameKey !== "unnamed business") {
      addBucket(`name:${nameKey}`, `Same name (${r.display_name})`, r)
    }
  }

  // Deduplicate overlapping groups by exact sorted member ID set
  const seenSets = new Set<string>()
  const groups: DuplicateGroup[] = []
  for (const [key, b] of buckets.entries()) {
    if (b.items.length < 2) continue
    const sig = b.items
      .map((i) => i.id)
      .sort()
      .join(",")
    if (seenSets.has(sig)) continue
    seenSets.add(sig)
    groups.push({ key, reason: b.reason, contacts: b.items })
  }
  return groups
}

/**
 * Merges a duplicate group: updates `keepId` with the user-reviewed `mergedDraft`,
 * and moves `duplicateIds` to Trash (deleted_at = now()) — NEVER permanently deletes them.
 */
export async function mergeDuplicateGroup(
  userId: string,
  keepId: string,
  duplicateIds: string[],
  mergedDraft: ContactDraft,
  categories?: ContactCategory[]
): Promise<ContactFull> {
  const updated = await updateContact(userId, keepId, mergedDraft, categories)
  const toTrash = duplicateIds.filter((id) => id !== keepId)
  if (toTrash.length > 0) {
    await softDeleteContacts(userId, toTrash)
  }
  return updated
}

// --- IMPORT PREVIEW MATCHING, BATCH EXECUTION & RESILIENT UNDO ---

export interface ImportDuplicateMatch {
  existingId: string
  existingName: string
  reason: string
  inTrash?: boolean
}

export interface ExistingContactMatchRow {
  id: string
  display_name: string
  first_name?: string | null
  last_name?: string | null
  company?: string | null
  primary_phone?: string | null
  primary_email?: string | null
  phones?: LabeledValue[] | null
  emails?: LabeledValue[] | null
  deleted_at?: string | null
}

export type ImportClassificationKind = "new" | "already_have" | "review"

export interface ImportRowClassification {
  index: number
  status: ImportClassificationKind
  reason: string
  matchedId?: string
  matchedName?: string
  matchedInTrash?: boolean
  matchedInFile?: boolean
}

export interface ImportAnalysisResult {
  existingTotalCount: number
  classifications: ImportRowClassification[]
  counts: { newCount: number; alreadyHaveCount: number; reviewCount: number }
  /** Legacy duplicate map for Standard (Skip/Merge/Add) mode — active contacts only */
  standardMatches: Map<number, ImportDuplicateMatch>
}

/**
 * Normalizes a phone number to digits only, ignoring US/NANP +1 / leading 1 on 11-digit numbers.
 * Returns empty string for values shorter than 7 digits.
 */
export function normalizePhoneForMatch(raw?: string | null): string {
  const digits = normalizeDigits(raw)
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1)
  return digits.length >= 7 ? digits : ""
}

function normalizeNameForMatch(raw?: string | null): string {
  const clean = String(raw || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
  if (!clean || clean === "unnamed contact" || clean === "unnamed business") return ""
  return clean
}

function extractNameKeys(r: {
  display_name?: string | null
  first_name?: string | null
  last_name?: string | null
}): Set<string> {
  const keys = new Set<string>()
  const dn = normalizeNameForMatch(r.display_name)
  if (dn) keys.add(dn)
  const fl = normalizeNameForMatch([r.first_name, r.last_name].filter(Boolean).join(" "))
  if (fl) keys.add(fl)
  return keys
}

interface IndexedMatchRecord {
  id: string
  displayName: string
  inTrash: boolean
  fromFile: boolean
  names: Set<string>
  phones: Set<string>
  emails: Set<string>
}

/**
 * Pure, testable import classifier:
 * - Matches against ALL existing contacts (active + Trash) using all phones (digits only, ignore +1),
 *   all emails (any case), and name.
 * - Same name + same phone/email => already_have (skip).
 * - Name-only match with no phone/email on either side => already_have (skip).
 * - Partial matches (same name + different details, or same phone/email + different name) => review.
 * - Also deduplicates within the imported file itself.
 */
export function classifyImportContacts(
  existingRows: ExistingContactMatchRow[],
  drafts: ContactDraft[]
): ImportAnalysisResult {
  const byPhone = new Map<string, IndexedMatchRecord[]>()
  const byEmail = new Map<string, IndexedMatchRecord[]>()
  const byName = new Map<string, IndexedMatchRecord[]>()

  const pushMap = (map: Map<string, IndexedMatchRecord[]>, key: string, rec: IndexedMatchRecord) => {
    if (!key) return
    const list = map.get(key)
    if (list) list.push(rec)
    else map.set(key, [rec])
  }

  const indexRecord = (rec: IndexedMatchRecord) => {
    for (const p of rec.phones) pushMap(byPhone, p, rec)
    for (const e of rec.emails) pushMap(byEmail, e, rec)
    for (const n of rec.names) pushMap(byName, n, rec)
  }

  for (const r of existingRows) {
    const phones = new Set<string>()
    for (const p of [r.primary_phone, ...(r.phones || []).map((x) => x.value)]) {
      const np = normalizePhoneForMatch(p)
      if (np) phones.add(np)
    }
    const emails = new Set<string>()
    for (const e of [r.primary_email, ...(r.emails || []).map((x) => x.value)]) {
      const ne = normalizeEmail(e)
      if (ne) emails.add(ne)
    }
    indexRecord({
      id: r.id,
      displayName: r.display_name,
      inTrash: Boolean(r.deleted_at),
      fromFile: false,
      names: extractNameKeys(r),
      phones,
      emails,
    })
  }

  const classifications: ImportRowClassification[] = []
  const standardMatches = new Map<number, ImportDuplicateMatch>()
  let newCount = 0
  let alreadyHaveCount = 0
  let reviewCount = 0

  drafts.forEach((d, idx) => {
    const dn = buildDisplayName(d)
    const inNames = extractNameKeys({
      display_name: dn,
      first_name: d.first_name,
      last_name: d.last_name,
    })
    const inPhones = new Set<string>()
    for (const p of d.phones || []) {
      const np = normalizePhoneForMatch(p.value)
      if (np) inPhones.add(np)
    }
    const inEmails = new Set<string>()
    for (const e of d.emails || []) {
      const ne = normalizeEmail(e.value)
      if (ne) inEmails.add(ne)
    }

    // Gather all candidate matches across phones, emails, and names
    const candidates = new Map<string, IndexedMatchRecord>()
    for (const p of inPhones) {
      for (const rec of byPhone.get(p) || []) candidates.set(rec.id, rec)
    }
    for (const e of inEmails) {
      for (const rec of byEmail.get(e) || []) candidates.set(rec.id, rec)
    }
    for (const n of inNames) {
      for (const rec of byName.get(n) || []) candidates.set(rec.id, rec)
    }

    let bestAlready: ImportRowClassification | null = null
    let bestReview: ImportRowClassification | null = null
    let bestActiveStd: ImportDuplicateMatch | null = null

    for (const cand of candidates.values()) {
      const sameName = Array.from(inNames).some((n) => cand.names.has(n))
      const samePhone = Array.from(inPhones).some((p) => cand.phones.has(p))
      const sameEmail = Array.from(inEmails).some((e) => cand.emails.has(e))
      const sameDetail = samePhone || sameEmail
      const eitherHasDetails =
        inPhones.size > 0 || inEmails.size > 0 || cand.phones.size > 0 || cand.emails.size > 0

      const suffix = cand.fromFile ? " (duplicate in file)" : cand.inTrash ? " (in Trash)" : ""

      if (!cand.fromFile && !cand.inTrash && !bestActiveStd) {
        bestActiveStd = {
          existingId: cand.id,
          existingName: cand.displayName,
          reason: sameEmail ? "Same email" : samePhone ? "Same phone" : "Same name",
        }
      }

      if (sameName && sameDetail) {
        bestAlready = {
          index: idx,
          status: "already_have",
          reason: `Same name & ${samePhone && sameEmail ? "phone/email" : samePhone ? "phone" : "email"}${suffix}`,
          matchedId: cand.fromFile ? undefined : cand.id,
          matchedName: cand.displayName,
          matchedInTrash: cand.inTrash,
          matchedInFile: cand.fromFile,
        }
        break
      }
      if (sameName && !eitherHasDetails) {
        bestAlready = {
          index: idx,
          status: "already_have",
          reason: `Same name (no phone/email)${suffix}`,
          matchedId: cand.fromFile ? undefined : cand.id,
          matchedName: cand.displayName,
          matchedInTrash: cand.inTrash,
          matchedInFile: cand.fromFile,
        }
        break
      }
      if (sameName && !sameDetail && eitherHasDetails && !bestReview) {
        bestReview = {
          index: idx,
          status: "review",
          reason: `Same name as "${cand.displayName}", different phone/email${suffix}`,
          matchedId: cand.fromFile ? undefined : cand.id,
          matchedName: cand.displayName,
          matchedInTrash: cand.inTrash,
          matchedInFile: cand.fromFile,
        }
      } else if (!sameName && sameDetail && !bestReview) {
        bestReview = {
          index: idx,
          status: "review",
          reason: `Same ${samePhone && sameEmail ? "phone & email" : samePhone ? "phone" : "email"} as "${cand.displayName}"${suffix}`,
          matchedId: cand.fromFile ? undefined : cand.id,
          matchedName: cand.displayName,
          matchedInTrash: cand.inTrash,
          matchedInFile: cand.fromFile,
        }
      }
    }

    if (bestActiveStd) {
      standardMatches.set(idx, bestActiveStd)
    }

    if (bestAlready) {
      alreadyHaveCount++
      classifications.push(bestAlready)
    } else if (bestReview) {
      reviewCount++
      classifications.push(bestReview)
      // Also index this row for in-file dedupe so exact copies later in the same file are skipped
      indexRecord({
        id: `__file_${idx}`,
        displayName: dn,
        inTrash: false,
        fromFile: true,
        names: inNames,
        phones: inPhones,
        emails: inEmails,
      })
    } else {
      newCount++
      classifications.push({
        index: idx,
        status: "new",
        reason: "New contact",
      })
      indexRecord({
        id: `__file_${idx}`,
        displayName: dn,
        inTrash: false,
        fromFile: true,
        names: inNames,
        phones: inPhones,
        emails: inEmails,
      })
    }
  })

  return {
    existingTotalCount: existingRows.length,
    classifications,
    counts: { newCount, alreadyHaveCount, reviewCount },
    standardMatches,
  }
}

/**
 * Fetches ONLY matching fields across ALL user contacts (including Trash) once per import,
 * then classifies every incoming draft as New, Already have, or Review.
 */
export async function analyzeImportAgainstExisting(
  userId: string,
  drafts: ContactDraft[]
): Promise<ImportAnalysisResult> {
  const existingRows: ExistingContactMatchRow[] = []
  let offset = 0
  const chunkSize = 1000
  while (true) {
    const { data, error } = await supabase
      .from("contacts")
      .select("id,display_name,first_name,last_name,company,primary_phone,primary_email,phones,emails,deleted_at")
      .eq("user_id", userId)
      .range(offset, offset + chunkSize - 1)
    if (error) throw new Error(error.message)
    const batch = (data || []) as ExistingContactMatchRow[]
    existingRows.push(...batch)
    if (batch.length < chunkSize) break
    offset += chunkSize
  }
  return classifyImportContacts(existingRows, drafts)
}

export async function findDuplicateMatchesForImport(
  userId: string,
  drafts: ContactDraft[]
): Promise<Map<number, ImportDuplicateMatch>> {
  const analysis = await analyzeImportAgainstExisting(userId, drafts)
  return analysis.standardMatches
}

export type DuplicateResolution = "skip" | "merge" | "add"

export interface MergedSnapshot {
  id: string
  display_name: string
  mergedAt: string
  previousRow: Record<string, unknown>
}

export interface ExecuteImportResult {
  batchId: string
  added: number
  merged: number
  skipped: number
  failed: number
  errors: string[]
}

/**
 * Executes an import batch. Creates the batch row UPFRONT and updates counts + snapshots
 * in a `finally` block so even a partly failed import can be cleanly undone.
 */
export async function executeImportBatch(
  userId: string,
  params: {
    format: ImportFormat
    fileName: string
    drafts: ContactDraft[]
    duplicateMatches: Map<number, ImportDuplicateMatch>
    resolutions: Map<number, DuplicateResolution>
    /** When provided ("Add new contacts only" mode), strictly enforces add/skip and never merges or edits existing contacts. */
    explicitActions?: Map<number, "add" | "skip">
  }
): Promise<ExecuteImportResult> {
  // 1. Ensure category_names exist ONLY for rows that will actually be imported
  let categories = await listCategories(userId, true)
  const catByLowerName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]))
  const neededNames = new Set<string>()
  params.drafts.forEach((d, i) => {
    const act: DuplicateResolution = params.explicitActions
      ? params.explicitActions.get(i) || "skip"
      : params.duplicateMatches.get(i)
      ? params.resolutions.get(i) || "skip"
      : "add"
    if (act === "skip") return
    for (const name of d.category_names || []) {
      const clean = name.trim()
      if (clean && !catByLowerName.has(clean.toLowerCase())) {
        neededNames.add(clean)
      }
    }
  })
  for (const name of neededNames) {
    try {
      const created = await createCategory(userId, name)
      categories.push(created)
      catByLowerName.set(created.name.trim().toLowerCase(), created)
    } catch {
      // Ignore individual category creation collision
    }
  }
  const catNameMap = new Map(categories.map((c) => [c.id, c.name]))

  // 2. Create batch record UPFRONT so partial failures are still undoable
  const { data: batchRow, error: batchErr } = await supabase
    .from("contact_import_batches")
    .insert({
      user_id: userId,
      source_format: params.format,
      file_name: params.fileName || null,
      added_count: 0,
      merged_count: 0,
      skipped_count: 0,
      merged_snapshots: [],
    })
    .select("id")
    .single()

  if (batchErr || !batchRow) throw new Error(batchErr?.message || "Failed to start import batch")
  const batchId = batchRow.id as string

  let added = 0
  let merged = 0
  let skipped = 0
  let failed = 0
  const errors: string[] = []
  const mergedSnapshots: MergedSnapshot[] = []
  const toInsert: Record<string, unknown>[] = []

  try {
    for (let i = 0; i < params.drafts.length; i++) {
      const rawDraft = params.drafts[i]
      // Map category_names -> category_ids
      const mappedCatIds = Array.from(
        new Set([
          ...(rawDraft.category_ids || []),
          ...(rawDraft.category_names || [])
            .map((n) => catByLowerName.get(n.trim().toLowerCase())?.id)
            .filter((id): id is string => Boolean(id)),
        ])
      )
      const draft: ContactDraft = { ...rawDraft, category_ids: mappedCatIds }

      const dup = params.duplicateMatches.get(i)
      const action: DuplicateResolution = params.explicitActions
        ? params.explicitActions.get(i) || "skip"
        : dup
        ? params.resolutions.get(i) || "skip"
        : "add"

      if (action === "skip") {
        skipped++
        continue
      }

      if (!params.explicitActions && action === "merge" && dup) {
        try {
          const existing = await getContactDetail(userId, dup.existingId, true)
          if (!existing) {
            toInsert.push(buildPayloadFromDraft(userId, draft, catNameMap, batchId))
            continue
          }
          const mergedDraft = mergeContactDrafts(existing, draft)
          const mergedPayload = buildPayloadFromDraft(userId, mergedDraft, catNameMap)
          const mergedAt = new Date().toISOString()
          mergedPayload.updated_at = mergedAt

          const { error: uErr } = await supabase
            .from("contacts")
            .update(mergedPayload)
            .eq("user_id", userId)
            .eq("id", existing.id)

          if (uErr) {
            failed++
            errors.push(`Row ${i + 1} (${existing.display_name}): ${uErr.message}`)
          } else {
            merged++
            mergedSnapshots.push({
              id: existing.id,
              display_name: existing.display_name,
              mergedAt,
              previousRow: { ...existing },
            })
            detailCache.delete(`${userId}:${existing.id}`)
          }
        } catch (err: unknown) {
          failed++
          errors.push(`Row ${i + 1}: ${err instanceof Error ? err.message : "Merge error"}`)
        }
        continue
      }

      toInsert.push(buildPayloadFromDraft(userId, draft, catNameMap, batchId))
    }

    // Batch inserts in chunks of 50
    const CHUNK = 50
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const slice = toInsert.slice(i, i + CHUNK)
      const { error: insErr } = await supabase.from("contacts").insert(slice)
      if (insErr) {
        // Fallback: try row-by-row for this chunk so valid rows still succeed
        for (const row of slice) {
          const { error: singleErr } = await supabase.from("contacts").insert(row)
          if (singleErr) {
            failed++
            errors.push(`"${String(row.display_name || "Contact")}": ${singleErr.message}`)
          } else {
            added++
          }
        }
      } else {
        added += slice.length
      }
    }
  } finally {
    // Always record whatever succeeded so even partly failed imports can be undone
    await supabase
      .from("contact_import_batches")
      .update({
        added_count: added,
        merged_count: merged,
        skipped_count: skipped,
        merged_snapshots: mergedSnapshots,
      })
      .eq("user_id", userId)
      .eq("id", batchId)
  }

  clearContactsCaches(userId)
  notifyContactsCountChanged()
  return { batchId, added, merged, skipped, failed, errors }
}

/**
 * Lists recent import batches WITHOUT fetching merged_snapshots (keeps egress tiny).
 */
export async function listImportBatches(userId: string): Promise<ContactImportBatchSummary[]> {
  const { data, error } = await supabase
    .from("contact_import_batches")
    .select(BATCH_SUMMARY_COLS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(25)

  if (error) throw new Error(error.message)
  return (data || []) as ContactImportBatchSummary[]
}

export interface UndoInspection {
  batchId: string
  addedCount: number
  mergedCount: number
  editedAfterImport: { id: string; display_name: string; updated_at: string }[]
}

/**
 * Fetches merged_snapshots for ONE batch only and detects whether any merged contacts
 * were manually edited after the import, so the UI can warn the user before overwriting them.
 */
export async function inspectUndoImport(userId: string, batchId: string): Promise<UndoInspection> {
  const { data: batch, error } = await supabase
    .from("contact_import_batches")
    .select("id,added_count,merged_count,merged_snapshots")
    .eq("user_id", userId)
    .eq("id", batchId)
    .single()

  if (error || !batch) throw new Error(error?.message || "Import batch not found.")

  const snapshots = (Array.isArray(batch.merged_snapshots)
    ? batch.merged_snapshots
    : []) as MergedSnapshot[]

  const editedAfterImport: { id: string; display_name: string; updated_at: string }[] = []
  if (snapshots.length > 0) {
    const ids = snapshots.map((s) => s.id)
    const { data: currentRows } = await supabase
      .from("contacts")
      .select("id,display_name,updated_at")
      .eq("user_id", userId)
      .in("id", ids)

    const currentById = new Map(
      (currentRows || []).map((r: { id: string; display_name: string; updated_at: string }) => [
        r.id,
        r,
      ])
    )

    for (const snap of snapshots) {
      const cur = currentById.get(snap.id)
      if (!cur) continue
      const curMs = new Date(cur.updated_at).getTime()
      const mergedMs = new Date(snap.mergedAt).getTime()
      // Allow 2s clock skew tolerance
      if (!Number.isNaN(curMs) && !Number.isNaN(mergedMs) && curMs > mergedMs + 2000) {
        editedAfterImport.push({
          id: cur.id,
          display_name: cur.display_name,
          updated_at: cur.updated_at,
        })
      }
    }
  }

  return {
    batchId,
    addedCount: Number(batch.added_count || 0),
    mergedCount: snapshots.length,
    editedAfterImport,
  }
}

export async function undoImportBatch(
  userId: string,
  batchId: string,
  options: { overwriteEdited: boolean }
): Promise<{ deletedAdded: number; restoredMerged: number; skippedEdited: number }> {
  const { data: batch, error } = await supabase
    .from("contact_import_batches")
    .select("id,merged_snapshots,undone_at")
    .eq("user_id", userId)
    .eq("id", batchId)
    .single()

  if (error || !batch) throw new Error(error?.message || "Import batch not found.")
  if (batch.undone_at) throw new Error("This import has already been undone.")

  // 1. Delete newly added contacts from this batch
  const { data: deletedRows, error: delErr } = await supabase
    .from("contacts")
    .delete()
    .eq("user_id", userId)
    .eq("import_batch_id", batchId)
    .select("id")
  if (delErr) throw new Error(delErr.message)
  const deletedAdded = (deletedRows || []).length

  // 2. Restore merged contacts from pre-merge snapshots
  const snapshots = (Array.isArray(batch.merged_snapshots)
    ? batch.merged_snapshots
    : []) as MergedSnapshot[]

  let restoredMerged = 0
  let skippedEdited = 0

  if (snapshots.length > 0) {
    const ids = snapshots.map((s) => s.id)
    const { data: currentRows } = await supabase
      .from("contacts")
      .select("id,updated_at")
      .eq("user_id", userId)
      .in("id", ids)
    const curUpdatedById = new Map(
      (currentRows || []).map((r: { id: string; updated_at: string }) => [r.id, r.updated_at])
    )

    for (const snap of snapshots) {
      const curUpd = curUpdatedById.get(snap.id)
      if (!curUpd) continue
      const isEdited =
        new Date(curUpd).getTime() > new Date(snap.mergedAt).getTime() + 2000
      if (isEdited && !options.overwriteEdited) {
        skippedEdited++
        continue
      }
      const prev = { ...snap.previousRow }
      delete prev.id
      delete prev.user_id
      delete prev.created_at
      prev.updated_at = new Date().toISOString()

      const { error: rErr } = await supabase
        .from("contacts")
        .update(prev)
        .eq("user_id", userId)
        .eq("id", snap.id)
      if (!rErr) restoredMerged++
    }
  }

  // 3. Mark batch as undone
  const { error: markErr } = await supabase
    .from("contact_import_batches")
    .update({ undone_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", batchId)
  if (markErr) throw new Error(markErr.message)

  clearContactsCaches(userId)
  notifyContactsCountChanged()
  return { deletedAdded, restoredMerged, skippedEdited }
}

// --- ON-DEMAND EXPORT FETCH ---

export async function fetchContactsForExport(
  userId: string,
  params: {
    scope: "all" | "filtered" | "selected"
    selectedIds?: string[]
    filterOpts?: Omit<ListContactsOptions, "page" | "pageSize">
  }
): Promise<ContactFull[]> {
  if (params.scope === "selected") {
    const ids = params.selectedIds || []
    if (ids.length === 0) return []
    const out: ContactFull[] = []
    for (let i = 0; i < ids.length; i += 100) {
      const slice = ids.slice(i, i + 100)
      const { data, error } = await supabase
        .from("contacts")
        .select(FULL_CONTACT_COLS)
        .eq("user_id", userId)
        .in("id", slice)
      if (error) throw new Error(error.message)
      out.push(...((data || []) as unknown as ContactFull[]))
    }
    return out
  }

  const out: ContactFull[] = []
  let offset = 0
  const chunk = 500
  while (true) {
    let query = supabase.from("contacts").select(FULL_CONTACT_COLS)
    if (params.scope === "filtered" && params.filterOpts) {
      query = applyListFilters(query, userId, {
        ...params.filterOpts,
        page: 1,
        pageSize: chunk,
      })
    } else {
      query = query.eq("user_id", userId).is("deleted_at", null)
    }
    const { data, error } = await query
      .order("display_name", { ascending: true })
      .range(offset, offset + chunk - 1)
    if (error) throw new Error(error.message)
    const rows = (data || []) as unknown as ContactFull[]
    out.push(...rows)
    if (rows.length < chunk) break
    offset += chunk
  }
  return out
}
