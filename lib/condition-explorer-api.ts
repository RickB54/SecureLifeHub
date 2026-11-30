"use client"

export type FrequencyTier = "very_frequent" | "frequent" | "occasional" | "rare" | "unspecified"

export const FREQUENCY_TIER_META: Record<FrequencyTier, { label: string; range: string; order: number }> = {
  very_frequent: { label: "Very frequent", range: "80–99%", order: 0 },
  frequent: { label: "Frequent", range: "30–79%", order: 1 },
  occasional: { label: "Occasional", range: "5–29%", order: 2 },
  rare: { label: "Rare", range: "1–4%", order: 3 },
  unspecified: { label: "Listed, frequency not given", range: "", order: 4 },
}

export interface ConditionSearchHit {
  mondo_id: string
  name: string
  description: string
}

export interface ConditionPhenotypeItem {
  hpo_id: string
  name: string
  frequency_tier: FrequencyTier
  frequency_label: string
  body_system: string
}

export interface ConditionDetailData {
  mondo_id: string | null
  name: string
  medlineplus: {
    title: string
    summary: string
    url: string
    specialistNote: string | null
  } | null
  phenotypes: ConditionPhenotypeItem[]
  monarch_url: string | null
  retrievedAt: string
  unavailable?: boolean
  error?: string
}

export interface SymptomMatchCandidate {
  mondo_id: string
  name: string
  matched_count: number
  total_input: number
  matched_phenotypes: ConditionPhenotypeItem[]
  other_phenotypes: ConditionPhenotypeItem[]
  monarch_url: string
}

export const POPULAR_CONDITIONS_DEFAULT: string[] = [
  "Lupus (SLE)",
  "Multiple sclerosis",
  "Sjogren's syndrome",
  "Rheumatoid arthritis",
  "Psoriasis",
  "Atopic dermatitis (eczema)",
  "Contact dermatitis",
  "Fungal skin infection",
  "Scabies",
  "Celiac disease",
  "Hypothyroidism",
  "Type 2 diabetes",
  "Vitamin B12 deficiency",
  "Fatty liver disease",
  "Peripheral neuropathy",
  "Fibromyalgia",
  "Lyme disease",
]

export const POPULAR_CONDITIONS_STORAGE_KEY = "slh_condition_explorer_popular_v1"
const CACHE_STORAGE_KEY = "slh_condition_explorer_cache_v1"
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

function readCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, { ts: number; data: T }>
    const hit = map[key]
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
      return hit.data
    }
  } catch {
    // ignore
  }
  return null
}

function writeCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY)
    const map: Record<string, { ts: number; data: any }> = raw ? JSON.parse(raw) : {}
    map[key] = { ts: Date.now(), data }
    const keys = Object.keys(map)
    if (keys.length > 80) {
      keys
        .sort((a, b) => map[a].ts - map[b].ts)
        .slice(0, keys.length - 80)
        .forEach((k) => delete map[k])
    }
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore quota errors
  }
}

export async function searchConditions(query: string): Promise<{ items: ConditionSearchHit[]; retrievedAt: string; unavailable?: boolean }> {
  const clean = query.trim().toLowerCase()
  if (clean.length < 2) return { items: [], retrievedAt: new Date().toISOString().slice(0, 10) }
  const cacheKey = `search::${clean}`
  const cached = readCache<{ items: ConditionSearchHit[]; retrievedAt: string }>(cacheKey)
  if (cached) return cached

  try {
    const res = await fetch(`/api/condition-explorer?action=search&q=${encodeURIComponent(clean)}`)
    const data = await res.json()
    if (!data?.unavailable && Array.isArray(data?.items)) {
      writeCache(cacheKey, { items: data.items, retrievedAt: data.retrievedAt })
    }
    return {
      items: Array.isArray(data?.items) ? data.items : [],
      retrievedAt: data?.retrievedAt || new Date().toISOString().slice(0, 10),
      unavailable: Boolean(data?.unavailable),
    }
  } catch {
    return { items: [], retrievedAt: new Date().toISOString().slice(0, 10), unavailable: true }
  }
}

export async function fetchConditionDetail(params: { mondoId?: string | null; name?: string | null }): Promise<ConditionDetailData> {
  const mondoId = (params.mondoId || "").trim()
  const name = (params.name || "").trim()
  const cacheKey = `cond::${(mondoId || name).toLowerCase()}`
  const cached = readCache<ConditionDetailData>(cacheKey)
  if (cached) return cached

  try {
    const qs = new URLSearchParams({ action: "condition" })
    if (mondoId) qs.set("mondoId", mondoId)
    if (name) qs.set("name", name)
    const res = await fetch(`/api/condition-explorer?${qs.toString()}`)
    const data = (await res.json()) as ConditionDetailData
    if (!data?.unavailable && (data.medlineplus || (data.phenotypes && data.phenotypes.length > 0))) {
      writeCache(cacheKey, data)
    }
    return data
  } catch {
    return {
      mondo_id: mondoId || null,
      name: name || mondoId,
      medlineplus: null,
      phenotypes: [],
      monarch_url: null,
      retrievedAt: new Date().toISOString().slice(0, 10),
      unavailable: true,
      error: "Source unavailable",
    }
  }
}

export async function runSymptomMatcher(
  hpoIds: string[]
): Promise<{ results: SymptomMatchCandidate[]; retrievedAt: string; unavailable?: boolean; error?: string }> {
  const sorted = Array.from(new Set(hpoIds.map((x) => x.toUpperCase()))).sort()
  if (sorted.length === 0) return { results: [], retrievedAt: new Date().toISOString().slice(0, 10) }

  const cacheKey = `match::${sorted.join(",")}`
  const cached = readCache<{ results: SymptomMatchCandidate[]; retrievedAt: string }>(cacheKey)
  if (cached) return cached

  try {
    const res = await fetch("/api/condition-explorer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hpoIds: sorted }),
    })
    const data = await res.json()
    if (!data?.unavailable && Array.isArray(data?.results)) {
      writeCache(cacheKey, { results: data.results, retrievedAt: data.retrievedAt })
    }
    return {
      results: Array.isArray(data?.results) ? data.results : [],
      retrievedAt: data?.retrievedAt || new Date().toISOString().slice(0, 10),
      unavailable: Boolean(data?.unavailable),
      error: data?.error,
    }
  } catch {
    return {
      results: [],
      retrievedAt: new Date().toISOString().slice(0, 10),
      unavailable: true,
      error: "Source unavailable",
    }
  }
}
