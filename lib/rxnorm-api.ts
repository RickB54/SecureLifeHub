"use client"

export interface RxNormDrugSuggestion {
  rxcui: string
  genericName: string
  brandNames: string[]
  strengthForms: string[]
  displayName: string
  score: number
}

export interface RxNormLookupResponse {
  suggestions: RxNormDrugSuggestion[]
  spellTerms?: string[]
  retrievedAt: string
  unavailable?: boolean
  error?: string
}

const RXNORM_CACHE_KEY = "slh_rxnorm_suggest_cache_v1"
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

function readCache(key: string): RxNormLookupResponse | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(RXNORM_CACHE_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, { ts: number; data: RxNormLookupResponse }>
    const hit = map[key]
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data
  } catch {
    // ignore
  }
  return null
}

function writeCache(key: string, data: RxNormLookupResponse): void {
  if (typeof window === "undefined") return
  try {
    const raw = localStorage.getItem(RXNORM_CACHE_KEY)
    const map: Record<string, { ts: number; data: RxNormLookupResponse }> = raw ? JSON.parse(raw) : {}
    map[key] = { ts: Date.now(), data }
    const keys = Object.keys(map)
    if (keys.length > 100) {
      keys
        .sort((a, b) => map[a].ts - map[b].ts)
        .slice(0, keys.length - 100)
        .forEach((k) => delete map[k])
    }
    localStorage.setItem(RXNORM_CACHE_KEY, JSON.stringify(map))
  } catch {
    // ignore
  }
}

/**
 * Converts letter-by-letter dictation (e.g. "A T O R V A S T A T I N" or "a. t. o. r. v. a.")
 * into a single assembled word ("atorvastatin").
 */
const SPOKEN_LETTER_MAP: Record<string, string> = {
  ay: "a", eh: "a", bee: "b", be: "b", see: "c", sea: "c", dee: "d", ee: "e",
  ef: "f", eff: "f", gee: "g", aitch: "h", eye: "i", jay: "j", kay: "k",
  el: "l", ell: "l", em: "m", en: "n", oh: "o", pee: "p", cue: "q", queue: "q",
  are: "r", ar: "r", ess: "s", tee: "t", tea: "t", you: "u", ewe: "u",
  vee: "v", doubleyou: "w", "double u": "w", ex: "x", why: "y", zee: "z", zed: "z",
}

export function assembleSpelledWord(spoken: string): string {
  const cleaned = String(spoken || "")
    .toLowerCase()
    .replace(/double\s+u/g, "doubleyou")
    .replace(/[.,!?;:\-]/g, " ")
    .trim()
  if (!cleaned) return ""
  const tokens = cleaned.split(/\s+/).filter(Boolean)
  const letters = tokens.map((tok) => {
    if (tok.length === 1 && /^[a-z]$/.test(tok)) return tok
    if (SPOKEN_LETTER_MAP[tok]) return SPOKEN_LETTER_MAP[tok]
    return tok
  })
  return letters.join("")
}

/**
 * Queries our server-side NLM RxNorm / RxNav proxy with ONLY the drug term
 * (zero personal identifiers) and caches results locally for 30 days.
 */
export async function fetchMedicationSuggestions(rawTerm: string): Promise<RxNormLookupResponse> {
  const clean = String(rawTerm || "")
    .replace(/[^a-zA-Z0-9\s\-/]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()

  if (clean.length < 2) {
    return { suggestions: [], retrievedAt: new Date().toISOString().slice(0, 10) }
  }

  const cached = readCache(clean)
  if (cached) return cached

  try {
    const res = await fetch(`/api/rxnorm/suggest?term=${encodeURIComponent(clean)}`)
    const data = (await res.json()) as RxNormLookupResponse
    if (!data?.unavailable) {
      writeCache(clean, data)
    }
    return {
      suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
      spellTerms: data?.spellTerms,
      retrievedAt: data?.retrievedAt || new Date().toISOString().slice(0, 10),
      unavailable: Boolean(data?.unavailable),
      error: data?.error,
    }
  } catch {
    return {
      suggestions: [],
      retrievedAt: new Date().toISOString().slice(0, 10),
      unavailable: true,
      error: "Source unavailable — NLM RxNorm did not respond.",
    }
  }
}
