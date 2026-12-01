import { NextRequest, NextResponse } from "next/server"

const USER_AGENT = "SecureLifeHub-RxNorm/1.0 (https://github.com/RickB54/SecureLifeHub)"
const TIMEOUT_MS = 9000
const MAX_RETRIES = 2

// Max 5 outbound requests/second throttle
const timestamps: number[] = []
async function throttle5PerSec(): Promise<void> {
  const now = Date.now()
  while (timestamps.length > 0 && now - timestamps[0] >= 1000) timestamps.shift()
  if (timestamps.length >= 5) {
    await new Promise((r) => setTimeout(r, Math.max(50, 1000 - (now - timestamps[0]))))
    return throttle5PerSec()
  }
  timestamps.push(Date.now())
}

async function fetchRxNav(url: string): Promise<Response> {
  let lastErr: any = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    await throttle5PerSec()
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      })
      clearTimeout(timer)
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) return res
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      clearTimeout(timer)
      lastErr = err
    }
    if (attempt < MAX_RETRIES) await new Promise((r) => setTimeout(r, 250 * (attempt + 1)))
  }
  throw lastErr || new Error("RxNorm unavailable")
}

export interface RxNormDrugSuggestion {
  rxcui: string
  genericName: string
  brandNames: string[]
  strengthForms: string[]
  displayName: string
  score: number
}

/**
 * Proxies ONLY the drug term (never patient identifiers) to NLM RxNorm / RxNav API:
 * - /REST/spellingsuggestions.json
 * - /REST/approximateTerm.json
 * - /REST/rxcui/{rxcui}/properties.json & related.json?tty=BN+IN+SCD+SBD
 */
export async function GET(req: NextRequest) {
  const rawTerm = (req.nextUrl.searchParams.get("term") || "").trim()
  const retrievedAt = new Date().toISOString().slice(0, 10)
  // Strip any accidental non-drug noise & cap length
  const term = rawTerm.replace(/[^a-zA-Z0-9\s\-/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)

  if (term.length < 2) {
    return NextResponse.json({ suggestions: [], retrievedAt })
  }

  try {
    // 1. Run spelling suggestions and approximateTerm in parallel
    const [spellRes, approxRes] = await Promise.all([
      fetchRxNav(`https://rxnav.nlm.nih.gov/REST/spellingsuggestions.json?name=${encodeURIComponent(term)}`).catch(() => null),
      fetchRxNav(`https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(term)}&maxEntries=8`).catch(() => null),
    ])

    const candidateRxcuis = new Map<string, { score: number; nameHint?: string }>()

    if (approxRes && approxRes.ok) {
      const approxJson = await approxRes.json()
      const cands: any[] = Array.isArray(approxJson?.approximateGroup?.candidate)
        ? approxJson.approximateGroup.candidate
        : []
      for (const c of cands) {
        const id = String(c?.rxcui || "").trim()
        if (!id) continue
        const sc = parseFloat(String(c?.score || "0")) || 0
        const prev = candidateRxcuis.get(id)
        if (!prev || sc > prev.score) {
          candidateRxcuis.set(id, { score: sc, nameHint: c?.name ? String(c.name) : undefined })
        }
      }
    }

    // If spelling suggestions returned close terms (e.g. "mehformin" -> "metformin"), resolve top 2 spelling hits too
    const spellTerms: string[] = []
    if (spellRes && spellRes.ok) {
      const spellJson = await spellRes.json()
      const list = spellJson?.suggestionGroup?.suggestionList?.suggestion
      if (Array.isArray(list)) {
        list.slice(0, 3).forEach((s: any) => {
          if (typeof s === "string" && s.trim()) spellTerms.push(s.trim())
        })
      }
    }

    for (const sTerm of spellTerms.slice(0, 2)) {
      const r = await fetchRxNav(
        `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(sTerm)}&search=1`
      ).catch(() => null)
      if (r && r.ok) {
        const j = await r.json()
        const ids: string[] = Array.isArray(j?.idGroup?.rxnormId) ? j.idGroup.rxnormId : []
        if (ids[0] && !candidateRxcuis.has(ids[0])) {
          candidateRxcuis.set(ids[0], { score: 100, nameHint: sTerm })
        }
      }
    }

    // Rank unique RxCUIs and enrich top 5 with generic, brand, and strength/form from RxNav
    const topIds = Array.from(candidateRxcuis.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 5)

    const suggestions: RxNormDrugSuggestion[] = []
    const seenGenerics = new Set<string>()

    for (const [rxcui, meta] of topIds) {
      const [propRes, relRes] = await Promise.all([
        fetchRxNav(`https://rxnav.nlm.nih.gov/REST/rxcui/${encodeURIComponent(rxcui)}/properties.json`).catch(() => null),
        fetchRxNav(`https://rxnav.nlm.nih.gov/REST/rxcui/${encodeURIComponent(rxcui)}/related.json?tty=BN+IN+SCD+SBD`).catch(() => null),
      ])

      let baseName = meta.nameHint || ""
      let tty = ""
      if (propRes && propRes.ok) {
        const pJson = await propRes.json()
        if (pJson?.properties?.name) baseName = String(pJson.properties.name)
        if (pJson?.properties?.tty) tty = String(pJson.properties.tty)
      }

      const brandNames: string[] = []
      const genericNames: string[] = []
      const strengthForms: string[] = []

      if (relRes && relRes.ok) {
        const rJson = await relRes.json()
        const groups: any[] = Array.isArray(rJson?.relatedGroup?.conceptGroup)
          ? rJson.relatedGroup.conceptGroup
          : []
        for (const g of groups) {
          const props: any[] = Array.isArray(g?.conceptProperties) ? g.conceptProperties : []
          if (g.tty === "BN") {
            props.slice(0, 4).forEach((p) => p?.name && brandNames.push(String(p.name)))
          } else if (g.tty === "IN") {
            props.slice(0, 2).forEach((p) => p?.name && genericNames.push(String(p.name)))
          } else if (g.tty === "SCD" || g.tty === "SBD") {
            props.slice(0, 3).forEach((p) => p?.name && strengthForms.push(String(p.name)))
          }
        }
      }

      const genericName = genericNames[0] || (tty === "IN" ? baseName : baseName)
      if (!genericName) continue
      const dedupKey = genericName.toLowerCase()
      if (seenGenerics.has(dedupKey)) continue
      seenGenerics.add(dedupKey)

      suggestions.push({
        rxcui,
        genericName,
        brandNames: Array.from(new Set(brandNames)).slice(0, 4),
        strengthForms: Array.from(new Set(strengthForms)).slice(0, 3),
        displayName:
          brandNames.length > 0
            ? `${genericName} (${brandNames.slice(0, 2).join(", ")})`
            : genericName,
        score: meta.score,
      })
    }

    return NextResponse.json({
      suggestions,
      spellTerms,
      retrievedAt,
    })
  } catch (err: any) {
    return NextResponse.json(
      {
        suggestions: [],
        unavailable: true,
        error: "Source unavailable — NLM RxNorm did not respond.",
        retrievedAt,
      },
      { status: 200 }
    )
  }
}
