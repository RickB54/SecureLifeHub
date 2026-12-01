import { NextRequest, NextResponse } from "next/server"

const USER_AGENT = "SecureLifeHub-ConditionExplorer/1.0 (https://github.com/RickB54/SecureLifeHub)"
const TIMEOUT_MS = 10000
const MAX_RETRIES = 2

// Simple in-memory token bucket throttle: max 5 outbound requests per second
const recentRequestTimestamps: number[] = []
async function throttle5PerSec(): Promise<void> {
  const now = Date.now()
  while (recentRequestTimestamps.length > 0 && now - recentRequestTimestamps[0] >= 1000) {
    recentRequestTimestamps.shift()
  }
  if (recentRequestTimestamps.length >= 5) {
    const waitMs = Math.max(50, 1000 - (now - recentRequestTimestamps[0]))
    await new Promise((r) => setTimeout(r, waitMs))
    return throttle5PerSec()
  }
  recentRequestTimestamps.push(Date.now())
}

async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  let lastErr: any = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    await throttle5PerSec()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          ...(init?.headers || {}),
        },
      })
      clearTimeout(timer)
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return res
      }
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      clearTimeout(timer)
      lastErr = err
    }
    if (attempt < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
    }
  }
  throw lastErr || new Error("Source unavailable")
}

function stripXmlTags(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function extractSpecialistHint(summary: string): string | null {
  const m = summary.match(
    /(?:see|consult|evaluated by|treated by|diagnosed by|specialist called|specialist known as|rheumatologist|dermatologist|neurologist|endocrinologist|gastroenterologist|cardiologist|allergist|immunologist|ophthalmologist|hematologist|hepatologist|urologist|orthopedist|infectious disease specialist)[^.]{0,140}\./i
  )
  return m ? m[0].trim() : null
}

async function fetchMedlinePlusTopic(term: string): Promise<{
  title: string
  summary: string
  url: string
  specialistNote: string | null
} | null> {
  const url = `https://wsearch.nlm.nih.gov/ws/query?db=healthTopics&term=${encodeURIComponent(term)}&retmax=3`
  const res = await fetchWithRetry(url, { headers: { Accept: "application/xml,text/xml" } })
  if (!res.ok) return null
  const xml = await res.text()

  const docMatch = xml.match(/<document\b[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/document>/i)
  if (!docMatch) return null
  const docUrl = docMatch[1]
  const docBody = docMatch[2]

  const titleMatch = docBody.match(/<content\s+name="title"[^>]*>([\s\S]*?)<\/content>/i)
  const summaryMatch = docBody.match(/<content\s+name="FullSummary"[^>]*>([\s\S]*?)<\/content>/i)
  const title = titleMatch ? stripXmlTags(titleMatch[1]) : term
  const summary = summaryMatch ? stripXmlTags(summaryMatch[1]) : ""
  if (!summary && !title) return null

  return {
    title,
    summary,
    url: docUrl,
    specialistNote: summary ? extractSpecialistHint(summary) : null,
  }
}

type FrequencyTier = "very_frequent" | "frequent" | "occasional" | "rare" | "unspecified"

function mapFrequencyTier(freqLabel?: string | null, freqId?: string | null): FrequencyTier {
  const f = `${freqId || ""} ${freqLabel || ""}`.toLowerCase()
  if (f.includes("hp:0040281") || f.includes("very frequent") || f.includes("obligate") || f.includes("hp:0040280")) {
    return "very_frequent"
  }
  if (f.includes("hp:0040282") || f.includes("frequent")) return "frequent"
  if (f.includes("hp:0040283") || f.includes("occasional")) return "occasional"
  if (f.includes("hp:0040284") || f.includes("very rare") || f.includes("hp:0040285") || f.includes("rare")) {
    return "rare"
  }
  return "unspecified"
}

function guessBodySystem(label: string): string {
  const s = label.toLowerCase()
  if (/skin|rash|pruritus|itch|erythema|dermat|alopecia|hair|nail|urticaria|blister|eczema|psoriasis|cutan|photosensitiv|ulcer/.test(s)) {
    return "Skin and itch"
  }
  if (/eye|ocular|vision|visual|optic|diplopia|retina|eyelid|blephar|conjunctiv|cornea|photophobia|blind/.test(s)) {
    return "Eyes"
  }
  if (/neuro|brain|ataxia|paresthesia|numb|tingl|weakness|spasm|tremor|seizure|headache|migraine|cognit|memory|dizz|vertigo|gait|neuropath|myelin|speech|dysarthria/.test(s)) {
    return "Nerves and brain"
  }
  if (/joint|arthralgia|arthritis|muscle|myalgia|myopathy|stiff|bone|skelet|back pain|spine|tendon|cramp/.test(s)) {
    return "Muscles and joints"
  }
  if (/liver|hepat|abdom|stomach|nausea|vomit|diarrhea|constipat|bowel|gastro|intestin|stool|jaundice|biliary|pancrea|celiac/.test(s)) {
    return "Digestive and liver"
  }
  if (/mouth|oral|throat|pharyn|tongue|saliva|xerostomia|aphthous|gingiv|dental|swallow|dysphagia/.test(s)) {
    return "Mouth and throat"
  }
  if (/heart|cardiac|chest|palpitat|arrhythmia|lung|pulmon|dyspnea|breath|cough|wheez|respirat|pleur|pericard/.test(s)) {
    return "Heart and lungs"
  }
  if (/urin|renal|kidney|bladder|genital|scrot|groin|pelvic|hematuria|proteinuria|nephrit/.test(s)) {
    return "Urinary and genital"
  }
  if (/thyroid|hormon|endocrin|cortisol|adrenal|diabetes|insulin|glucose|parathyroid/.test(s)) {
    return "Hormonal"
  }
  if (/sleep|insomnia|anxiety|depress|mood|psychiat|irritab/.test(s)) {
    return "Mood and sleep"
  }
  return "General and whole body"
}

async function searchMonarchDiseases(q: string) {
  const url = `https://api.monarchinitiative.org/v3/api/search?q=${encodeURIComponent(q)}&category=biolink:Disease&limit=12`
  const res = await fetchWithRetry(url, { headers: { Accept: "application/json" } })
  if (!res.ok) return []
  const data = await res.json()
  const items: any[] = Array.isArray(data?.items) ? data.items : []
  return items
    .filter((i) => i?.id && i?.name)
    .map((i) => ({
      mondo_id: String(i.id),
      name: String(i.name),
      description: i.description ? String(i.description) : "",
    }))
}

async function fetchMonarchDiseasePhenotypes(mondoId: string) {
  const entityUrl = `https://api.monarchinitiative.org/v3/api/entity/${encodeURIComponent(mondoId)}`
  const assocUrl = `https://api.monarchinitiative.org/v3/api/association?subject=${encodeURIComponent(
    mondoId
  )}&category=biolink:DiseaseToPhenotypicFeatureAssociation&limit=200`

  const [entityRes, assocRes] = await Promise.all([
    fetchWithRetry(entityUrl, { headers: { Accept: "application/json" } }).catch(() => null),
    fetchWithRetry(assocUrl, { headers: { Accept: "application/json" } }).catch(() => null),
  ])

  let entityName = ""
  if (entityRes && entityRes.ok) {
    const entity = await entityRes.json()
    entityName = entity?.name || ""
  }

  const phenotypes: Array<{
    hpo_id: string
    name: string
    frequency_tier: FrequencyTier
    frequency_label: string
    body_system: string
    closure_ids?: string[]
  }> = []

  if (assocRes && assocRes.ok) {
    const assoc = await assocRes.json()
    const items: any[] = Array.isArray(assoc?.items) ? assoc.items : []
    const seen = new Set<string>()
    for (const row of items) {
      const hpoId = String(row?.object || "")
      const name = String(row?.object_label || "").trim()
      if (!hpoId || !name || seen.has(hpoId)) continue
      seen.add(hpoId)
      const freqId = row?.frequency_qualifier || null
      const freqLabel = row?.frequency_qualifier_label || ""
      const closureIds = Array.isArray(row?.object_closure)
        ? row.object_closure.map((c: any) => String(c).toUpperCase())
        : []
      phenotypes.push({
        hpo_id: hpoId,
        name,
        frequency_tier: mapFrequencyTier(freqLabel, freqId),
        frequency_label: freqLabel || "Listed, frequency not given",
        body_system: guessBodySystem(name),
        closure_ids: closureIds,
      })
    }
  }

  return { entityName, phenotypes }
}

async function runMonarchPhenotypeSimilarity(hpoIds: string[]) {
  // Monarch v3 semsim compare against human diseases
  const url = "https://api.monarchinitiative.org/v3/api/semsim/search"
  const res = await fetchWithRetry(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      termset: hpoIds,
      group: "Human Diseases",
      metric: "ancestor_information_content",
      limit: 15,
    }),
  })
  if (!res.ok) return []
  const data = await res.json()
  const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []
  return list.slice(0, 15).map((entry: any) => {
    const sub = entry?.subject || entry
    const mondoId = String(sub?.id || entry?.id || "")
    const name = String(sub?.name || entry?.name || mondoId)
    return {
      mondo_id: mondoId,
      name,
    }
  }).filter((x) => x.mondo_id)
}

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get("action") || ""
  const retrievedAt = new Date().toISOString().slice(0, 10)

  try {
    if (action === "search") {
      const q = (req.nextUrl.searchParams.get("q") || "").trim()
      if (q.length < 2) return NextResponse.json({ items: [], retrievedAt })
      const items = await searchMonarchDiseases(q)
      return NextResponse.json({ items, retrievedAt })
    }

    if (action === "condition") {
      const mondoIdParam = (req.nextUrl.searchParams.get("mondoId") || "").trim()
      const nameParam = (req.nextUrl.searchParams.get("name") || "").trim()

      let mondoId = mondoIdParam
      let resolvedName = nameParam

      if (!mondoId && nameParam) {
        const hits = await searchMonarchDiseases(nameParam)
        if (hits.length > 0) {
          mondoId = hits[0].mondo_id
          if (!resolvedName) resolvedName = hits[0].name
        }
      }

      const [monarchData, medlineData] = await Promise.all([
        mondoId
          ? fetchMonarchDiseasePhenotypes(mondoId).catch(() => ({ entityName: resolvedName, phenotypes: [] }))
          : Promise.resolve({ entityName: resolvedName, phenotypes: [] }),
        fetchMedlinePlusTopic(resolvedName || mondoId).catch(() => null),
      ])

      const finalName = monarchData.entityName || medlineData?.title || resolvedName || mondoId

      // If MedlinePlus didn't match MONDO id initially, retry with resolved entityName
      let finalMedline = medlineData
      if (!finalMedline && monarchData.entityName && monarchData.entityName !== resolvedName) {
        finalMedline = await fetchMedlinePlusTopic(monarchData.entityName).catch(() => null)
      }

      return NextResponse.json({
        mondo_id: mondoId || null,
        name: finalName,
        medlineplus: finalMedline,
        phenotypes: monarchData.phenotypes,
        monarch_url: mondoId ? `https://monarchinitiative.org/${encodeURIComponent(mondoId)}` : null,
        retrievedAt,
      })
    }

    if (action === "hpo") {
      const q = (req.nextUrl.searchParams.get("q") || "").trim()
      if (q.length < 2) return NextResponse.json({ items: [], retrievedAt })
      const url = `https://clinicaltables.nlm.nih.gov/api/hpo/v3/search?terms=${encodeURIComponent(q)}&maxList=12&ef=id,name`
      const res = await fetchWithRetry(url, { headers: { Accept: "application/json" } })
      if (!res.ok) return NextResponse.json({ items: [], retrievedAt, unavailable: true })
      const data = await res.json()
      const codes: string[] = Array.isArray(data?.[1]) ? data[1] : []
      const displayRows: any[][] = Array.isArray(data?.[3]) ? data[3] : []
      const items = codes
        .map((code, idx) => ({
          hpo_id: String(code),
          name: Array.isArray(displayRows[idx]) ? String(displayRows[idx][1] || displayRows[idx][0] || code) : String(code),
        }))
        .filter((x) => x.name)
      return NextResponse.json({ items, retrievedAt })
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json(
      {
        unavailable: true,
        error: "Source unavailable — MedlinePlus or Monarch Initiative did not respond in time.",
        detail: err?.message || "",
        retrievedAt,
      },
      { status: 200 }
    )
  }
}

export async function POST(req: NextRequest) {
  const retrievedAt = new Date().toISOString().slice(0, 10)
  try {
    const body = await req.json()
    const hpoIds: string[] = Array.isArray(body?.hpoIds)
      ? body.hpoIds.map((x: any) => String(x).trim()).filter((x: string) => /^HP:\d+$/i.test(x))
      : []

    if (hpoIds.length === 0) {
      return NextResponse.json({ results: [], retrievedAt })
    }

    const candidates = await runMonarchPhenotypeSimilarity(hpoIds)
    const inputSet = new Set(hpoIds.map((id) => id.toUpperCase()))

    // Fetch phenotype lists for the top 15 candidates (throttled) so we can show exact matched vs not-matched overlap
    const detailed = []
    for (const cand of candidates.slice(0, 15)) {
      const info = await fetchMonarchDiseasePhenotypes(cand.mondo_id).catch(() => ({
        entityName: cand.name,
        phenotypes: [],
      }))
      const matched = info.phenotypes.filter(
        (p) =>
          inputSet.has(p.hpo_id.toUpperCase()) ||
          Boolean(p.closure_ids?.some((cid) => inputSet.has(cid)))
      )
      const matchedSet = new Set(matched.map((p) => p.hpo_id.toUpperCase()))
      const notMatched = info.phenotypes.filter((p) => !matchedSet.has(p.hpo_id.toUpperCase()))
      detailed.push({
        mondo_id: cand.mondo_id,
        name: info.entityName || cand.name,
        matched_count: Math.min(hpoIds.length, matched.length),
        total_input: hpoIds.length,
        matched_phenotypes: matched.map(({ closure_ids: _c, ...rest }) => rest),
        other_phenotypes: notMatched.slice(0, 40).map(({ closure_ids: _c, ...rest }) => rest),
        monarch_url: `https://monarchinitiative.org/${encodeURIComponent(cand.mondo_id)}`,
      })
    }

    detailed.sort((a, b) => b.matched_count - a.matched_count)
    return NextResponse.json({ results: detailed, retrievedAt })
  } catch (err: any) {
    return NextResponse.json(
      {
        unavailable: true,
        results: [],
        error: "Source unavailable — Monarch Initiative phenotype similarity service did not respond.",
        detail: err?.message || "",
        retrievedAt,
      },
      { status: 200 }
    )
  }
}
