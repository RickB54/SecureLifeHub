/**
 * Per-record Vault Details Loader & Cache
 *
 * - State machine keyed by record id: "idle" | "loading" | "loaded" | "error"
 * - Independent of the list array so list refreshes/syncs never drop loaded details
 * - Deduplicates in-flight requests, enforces a 10s timeout + AbortController,
 *   always clears in-flight state in `finally`, and ignores/aborts stale responses.
 * - Used by both desktop Details Drawer and phone Details Sheet.
 */

export type RecordLoadStatus = "idle" | "loading" | "loaded" | "error"

export interface RecordLoadState {
  status: RecordLoadStatus
  data: any | null
  error: string | null
  updatedAt: number
}

export type FetchDetailsFn = (id: string, signal?: AbortSignal) => Promise<any>

const DEFAULT_TIMEOUT_MS = 10_000

/**
 * A cache entry missing password, notes, or custom fields keys counts as NOT loaded.
 * (Empty strings or null values ARE valid when the key is present from `select("*")`;
 * Tier 1 light projections omit these keys completely.)
 */
export function hasCompleteVaultDetails(rec: any): boolean {
  if (!rec || typeof rec !== "object") return false
  if (String(rec.id || "").startsWith("m")) return true // mock records are already complete
  if (!rec._detailsLoaded) return false

  const meta = rec.item_metadata && typeof rec.item_metadata === "object" ? rec.item_metadata : null
  const hasPasswordKey =
    Object.prototype.hasOwnProperty.call(rec, "password") ||
    (meta !== null && Object.prototype.hasOwnProperty.call(meta, "password"))
  const hasNotesKey =
    Object.prototype.hasOwnProperty.call(rec, "notes") ||
    (meta !== null && Object.prototype.hasOwnProperty.call(meta, "notes"))
  const hasCustomFieldsKey =
    Object.prototype.hasOwnProperty.call(rec, "custom_fields") ||
    Object.prototype.hasOwnProperty.call(rec, "item_metadata")

  return hasPasswordKey && hasNotesKey && hasCustomFieldsKey
}

/**
 * Merge a fresh list item with cached full details without ever dropping loaded fields.
 */
export function mergeListWithCachedDetails(listRecord: any, cachedDetails: any): any {
  if (!listRecord) return cachedDetails || null
  if (!cachedDetails) return listRecord
  return {
    ...listRecord,
    password:
      Object.prototype.hasOwnProperty.call(cachedDetails, "password")
        ? cachedDetails.password
        : listRecord.password,
    notes:
      Object.prototype.hasOwnProperty.call(cachedDetails, "notes")
        ? cachedDetails.notes
        : listRecord.notes,
    item_metadata:
      Object.prototype.hasOwnProperty.call(cachedDetails, "item_metadata")
        ? cachedDetails.item_metadata
        : listRecord.item_metadata,
    custom_fields:
      Object.prototype.hasOwnProperty.call(cachedDetails, "custom_fields")
        ? cachedDetails.custom_fields
        : listRecord.custom_fields,
    attachments: cachedDetails.attachments ?? listRecord.attachments,
    picture: cachedDetails.picture ?? listRecord.picture,
    image: cachedDetails.image ?? listRecord.image,
    tags: cachedDetails.tags ?? listRecord.tags,
    _detailsLoaded: hasCompleteVaultDetails(cachedDetails),
  }
}

interface InFlightEntry {
  controller: AbortController
  promise: Promise<any>
  seq: number
}

export class VaultDetailsLoader {
  private states = new Map<string, RecordLoadState>()
  private cacheById = new Map<string, any>()
  private inFlight = new Map<string, InFlightEntry>()
  private listeners = new Set<() => void>()
  private activeId: string | null = null
  private seqCounter = 0
  private timeoutMs: number
  private fetcher: FetchDetailsFn | null = null

  constructor(options?: { timeoutMs?: number; fetcher?: FetchDetailsFn | null }) {
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.fetcher = options?.fetcher ?? null
  }

  setFetcher(fetcher: FetchDetailsFn | null | undefined) {
    this.fetcher = fetcher ?? null
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit() {
    this.listeners.forEach((fn) => {
      try {
        fn()
      } catch {
        // ignore listener errors
      }
    })
  }

  getActiveId(): string | null {
    return this.activeId
  }

  getState(id: string | null | undefined): RecordLoadState {
    if (!id) {
      return { status: "idle", data: null, error: null, updatedAt: 0 }
    }
    const existing = this.states.get(id)
    if (existing) return existing
    const cached = this.cacheById.get(id)
    if (cached && hasCompleteVaultDetails(cached)) {
      return { status: "loaded", data: cached, error: null, updatedAt: Date.now() }
    }
    return { status: "idle", data: null, error: null, updatedAt: 0 }
  }

  getCached(id: string): any | null {
    const cached = this.cacheById.get(id)
    return cached && hasCompleteVaultDetails(cached) ? cached : null
  }

  /**
   * Update cache when a record is edited/saved or hydrated externally.
   */
  seedCache(id: string, fullRecord: any) {
    if (!id || !fullRecord) return
    const merged = { ...this.cacheById.get(id), ...fullRecord }
    if (hasCompleteVaultDetails(merged)) {
      this.cacheById.set(id, merged)
      this.states.set(id, {
        status: "loaded",
        data: merged,
        error: null,
        updatedAt: Date.now(),
      })
      this.emit()
    }
  }

  /**
   * Called whenever the list array refreshes or syncs: merges list metadata
   * into cached records by id and NEVER drops loaded details or resets to placeholders.
   */
  syncListRecords(listRecords: any[]) {
    let changed = false
    for (const rec of listRecords) {
      if (!rec?.id) continue
      const cached = this.cacheById.get(rec.id)
      if (cached && hasCompleteVaultDetails(cached)) {
        const metaChanged =
          cached.title !== rec.title ||
          cached.username !== rec.username ||
          cached.website !== rec.website ||
          cached.category !== rec.category ||
          cached.folder_id !== rec.folder_id ||
          cached.is_favorite !== rec.is_favorite ||
          cached.is_archived !== rec.is_archived ||
          cached.updated_at !== rec.updated_at
        if (metaChanged) {
          const merged = mergeListWithCachedDetails(rec, cached)
          this.cacheById.set(rec.id, merged)
          const curState = this.states.get(rec.id)
          if (curState && curState.status === "loaded") {
            this.states.set(rec.id, { ...curState, data: merged })
            changed = true
          }
        }
      } else if (hasCompleteVaultDetails(rec)) {
        this.cacheById.set(rec.id, rec)
        const curState = this.states.get(rec.id)
        if (!curState || curState.status === "idle") {
          this.states.set(rec.id, {
            status: "loaded",
            data: rec,
            error: null,
            updatedAt: Date.now(),
          })
          changed = true
        }
      }
    }
    if (changed) this.emit()
  }

  /**
   * Select a record for the drawer/sheet. Aborts stale in-flight requests for
   * previously selected records, renders immediately if cached, or loads on demand.
   */
  select(id: string | null, listRecord?: any): Promise<any | null> {
    const prevId = this.activeId
    this.activeId = id

    // Abort previous active record's in-flight request when switching to a different record
    if (prevId && prevId !== id) {
      const prevFlight = this.inFlight.get(prevId)
      if (prevFlight) {
        prevFlight.controller.abort()
        this.inFlight.delete(prevId)
      }
    }

    if (!id) {
      this.emit()
      return Promise.resolve(null)
    }

    return this.load(id, listRecord, { force: false })
  }

  /**
   * Load full details for `id`. Deduplicates in-flight requests unless `force` is true.
   */
  async load(id: string, listRecord?: any, options?: { force?: boolean }): Promise<any | null> {
    if (!id) return null
    const force = Boolean(options?.force)

    // 1. Check independent id-keyed cache first
    if (!force) {
      const cached = this.cacheById.get(id)
      if (cached && hasCompleteVaultDetails(cached)) {
        const merged = listRecord ? mergeListWithCachedDetails(listRecord, cached) : cached
        this.cacheById.set(id, merged)
        this.states.set(id, {
          status: "loaded",
          data: merged,
          error: null,
          updatedAt: Date.now(),
        })
        this.emit()
        return merged
      }

      // If the list record itself already has complete details (e.g. mock record)
      if (listRecord && hasCompleteVaultDetails(listRecord)) {
        this.cacheById.set(id, listRecord)
        this.states.set(id, {
          status: "loaded",
          data: listRecord,
          error: null,
          updatedAt: Date.now(),
        })
        this.emit()
        return listRecord
      }
    }

    // 2. Deduplicate an active non-aborted in-flight request for the same id
    const existingFlight = this.inFlight.get(id)
    if (!force && existingFlight && !existingFlight.controller.signal.aborted) {
      const cur = this.states.get(id)
      if (!cur || cur.status !== "loading") {
        this.states.set(id, {
          status: "loading",
          data: this.cacheById.get(id) || null,
          error: null,
          updatedAt: Date.now(),
        })
        this.emit()
      }
      return existingFlight.promise
    }

    // If forcing retry, abort any previous flight for this id
    if (existingFlight) {
      existingFlight.controller.abort()
      this.inFlight.delete(id)
    }

    if (!this.fetcher) {
      const errMsg = "Vault details loader is not available."
      console.error("[VaultDetailsLoader] Missing fetcher for record:", id)
      this.states.set(id, { status: "error", data: null, error: errMsg, updatedAt: Date.now() })
      this.emit()
      return null
    }

    const seq = ++this.seqCounter
    const controller = new AbortController()
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null

    this.states.set(id, {
      status: "loading",
      data: null,
      error: null,
      updatedAt: Date.now(),
    })
    this.emit()

    const runPromise = (async () => {
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            controller.abort()
            reject(new Error(`Timed out after ${Math.round(this.timeoutMs / 1000)}s while loading record.`))
          }, this.timeoutMs)
        })

        const fetchPromise = Promise.resolve().then(() => this.fetcher!(id, controller.signal))
        const result = await Promise.race([fetchPromise, timeoutPromise])

        // Ignore if aborted or superseded by a newer request for this id
        if (controller.signal.aborted || this.inFlight.get(id)?.seq !== seq) {
          return null
        }

        if (!result || typeof result !== "object") {
          throw new Error("Server returned no details for this record.")
        }

        const candidate = {
          ...(listRecord || {}),
          ...result,
          _detailsLoaded: true,
        }

        if (!hasCompleteVaultDetails(candidate)) {
          throw new Error("Record response is missing required detail fields (password, notes, or custom fields).")
        }

        this.cacheById.set(id, candidate)
        this.states.set(id, {
          status: "loaded",
          data: candidate,
          error: null,
          updatedAt: Date.now(),
        })
        this.emit()
        return candidate
      } catch (err: any) {
        // Ignore superseded requests so an old abort never clobbers a newer selection
        if (this.inFlight.get(id)?.seq !== seq) {
          return null
        }

        // Ignore silent aborts caused by switching selection (unless timed out)
        const isUserSwitchAbort =
          controller.signal.aborted &&
          this.activeId !== id &&
          !(err?.message || "").includes("Timed out")
        if (isUserSwitchAbort) {
          // Reset back to idle so re-selecting later starts cleanly
          if (this.states.get(id)?.status === "loading") {
            this.states.set(id, { status: "idle", data: null, error: null, updatedAt: Date.now() })
            this.emit()
          }
          return null
        }

        const errMsg = err?.message || "Unexpected error while loading record."
        console.error(`[VaultDetailsLoader] Failed to load record ${id}:`, err)
        this.states.set(id, {
          status: "error",
          data: null,
          error: errMsg,
          updatedAt: Date.now(),
        })
        this.emit()
        return null
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle)
        if (this.inFlight.get(id)?.seq === seq) {
          this.inFlight.delete(id)
        }
      }
    })()

    this.inFlight.set(id, { controller, promise: runPromise, seq })
    return runPromise
  }

  retry(id: string, listRecord?: any): Promise<any | null> {
    this.activeId = id
    return this.load(id, listRecord, { force: true })
  }

  dispose() {
    this.inFlight.forEach((entry) => entry.controller.abort())
    this.inFlight.clear()
    this.listeners.clear()
  }
}
