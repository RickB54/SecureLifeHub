"use client"

import { fetchOfficialDrugLabels, type OfficialDrugLabel } from "./drug-database"
import { getDayIntervalFromFrequency, getEffectiveReminderTimes, isMedAsNeeded, parseReminderTimes } from "./pill-count"
import { extractDateOnlyStr, toLocalDateKeyStr, type ReviewedInteractionPair } from "./med-day-notes"

// ============================================================================
// 1. SHARED RX QUICK IMPORT PRESET GROUPS (Single Source of Truth)
// ============================================================================
export interface RxPresetMed {
  name: string
  dosage: string
  frequency: string
  shape: string
  color: string
  quantity: number
  purpose: string
}

export interface RxPresetGroup {
  id: string
  label: string
  color: string
  meds: RxPresetMed[]
}

export const RX_IMPORT_PRESET_GROUPS: RxPresetGroup[] = [
  {
    id: "rash",
    label: "Severe Rash",
    color: "text-red-400",
    meds: [
      { name: "Prednisone", dosage: "10mg", frequency: "As directed", shape: "round", color: "#FFFFFF", quantity: 21, purpose: "Severe Rash" },
      { name: "Famotidine", dosage: "20mg", frequency: "Twice daily", shape: "round", color: "#FFFFFF", quantity: 60, purpose: "Stomach Protection (with Rash Meds)" },
      { name: "Loratadine", dosage: "10mg", frequency: "Once daily", shape: "round", color: "#FFFFFF", quantity: 30, purpose: "Allergy/Rash" },
      { name: "Hydroxyzine", dosage: "25mg", frequency: "Every 6 hours", shape: "round", color: "#FFFFFF", quantity: 30, purpose: "Itching/Rash" },
    ],
  },
  {
    id: "cold",
    label: "Cold Medicine",
    color: "text-blue-400",
    meds: [
      { name: "Tylenol Cold & Flu", dosage: "500-325mg", frequency: "Every 4-6 hours", shape: "capsule", color: "#FF4444", quantity: 24, purpose: "Cold & Flu Symptoms" },
      { name: "NyQuil / DayQuil", dosage: "30ml", frequency: "Every 6 hours", shape: "liquid", color: "#4169E1", quantity: 2, purpose: "Multi-symptom Cold" },
      { name: "Theraflu", dosage: "1 packet", frequency: "Every 4 hours", shape: "powder", color: "#FFD700", quantity: 6, purpose: "Flu Relief" },
      { name: "Robitussin", dosage: "10ml", frequency: "Every 4-6 hours", shape: "liquid", color: "#FF4444", quantity: 1, purpose: "Cough Relief" },
      { name: "Mucinex", dosage: "600mg", frequency: "Every 12 hours", shape: "oval", color: "#32CD32", quantity: 20, purpose: "Chest Congestion" },
      { name: "Sudafed", dosage: "30mg", frequency: "Every 4-6 hours", shape: "round", color: "#FF4444", quantity: 24, purpose: "Nasal Congestion" },
      { name: "Alka-Seltzer Plus", dosage: "2 tablets", frequency: "Every 4 hours", shape: "round", color: "#FFFFFF", quantity: 20, purpose: "Severe Cold" },
    ],
  },
  {
    id: "pain",
    label: "Pain Relief",
    color: "text-purple-400",
    meds: [
      { name: "Tylenol", dosage: "500mg", frequency: "Every 4-6 hours", shape: "round", color: "#FFFFFF", quantity: 50, purpose: "Pain/Fever" },
      { name: "Bufferin", dosage: "325mg", frequency: "Every 4 hours", shape: "round", color: "#FFFFFF", quantity: 30, purpose: "Pain/Inflammation" },
      { name: "Aspirin", dosage: "81mg", frequency: "Once daily", shape: "round", color: "#FFFFFF", quantity: 100, purpose: "Pain/Heart" },
      { name: "Acetaminophen", dosage: "500mg", frequency: "Every 6 hours", shape: "round", color: "#FFFFFF", quantity: 50, purpose: "Pain Relief" },
      { name: "Codeine", dosage: "30mg", frequency: "Every 4-6 hours", shape: "round", color: "#FFFFFF", quantity: 20, purpose: "Moderate to Severe Pain" },
      { name: "Ibuprofen (Advil, Motrin)", dosage: "200-400mg", frequency: "Every 4-6 hours", shape: "round", color: "#FFFFFF", quantity: 50, purpose: "Inflammation/Pain" },
    ],
  },
  {
    id: "antihistamine",
    label: "Antihistamines (Runny Nose & Sneezing)",
    color: "text-teal-400",
    meds: [
      { name: "Diphenhydramine (Benadryl)", dosage: "25mg", frequency: "Every 4-6 hours", shape: "round", color: "#FF69B4", quantity: 24, purpose: "Allergy/Runny Nose" },
      { name: "Loratadine (Claritin)", dosage: "10mg", frequency: "Once daily", shape: "round", color: "#FFFFFF", quantity: 30, purpose: "Allergy Relief" },
      { name: "Cetirizine (Zyrtec)", dosage: "10mg", frequency: "Once daily", shape: "round", color: "#FFFFFF", quantity: 30, purpose: "Allergy Relief" },
      { name: "Fexofenadine (Allegra)", dosage: "180mg", frequency: "Once daily", shape: "oval", color: "#FFD700", quantity: 30, purpose: "Allergy Relief" },
      { name: "Chlorpheniramine", dosage: "4mg", frequency: "Every 4-6 hours", shape: "round", color: "#FFFF00", quantity: 100, purpose: "Allergy/Cold" },
    ],
  },
]

export const RX_PRESET_GROUP_LABELS = RX_IMPORT_PRESET_GROUPS.map((g) => g.label)

/** Normalize a medication name for deduplication between saved meds and Rx Import presets */
export function normalizeMedBaseName(name?: string | null): string {
  const raw = String(name || "").toLowerCase().trim()
  // Strip parenthetical brand aliases like "Loratadine (Claritin)" -> "loratadine"
  const withoutParens = raw.replace(/\([^)]*\)/g, " ")
  // Strip trailing dosage tokens if accidentally in title
  return withoutParens.replace(/\s+/g, " ").trim()
}

export function isPresetMatchingSavedMed(presetName: string, savedTitle: string, savedGeneric?: string): boolean {
  const pNorm = normalizeMedBaseName(presetName)
  const sNorm = normalizeMedBaseName(savedTitle)
  if (!pNorm || !sNorm) return false
  if (pNorm === sNorm) return true
  if (savedGeneric && normalizeMedBaseName(savedGeneric) === pNorm) return true
  // Also match parenthetical aliases inside presetName, e.g., "Diphenhydramine (Benadryl)" vs "Benadryl"
  const parensMatch = presetName.match(/\(([^)]+)\)/)
  if (parensMatch) {
    const aliases = parensMatch[1]
      .split(/[,/]/)
      .map((a) => normalizeMedBaseName(a))
      .filter(Boolean)
    if (aliases.includes(sNorm)) return true
  }
  return false
}

// ============================================================================
// 2. PAIRWISE FDA / DAILYMED INTERACTION & CONTRADICTION CHECKER (30-day cache)
// Note: NLM RxNav Drug Interaction API was discontinued on Jan 2, 2024.
// This checker uses only official FDA / DailyMed drug labels already fetched via
// /api/drug-label and cached in browser localStorage (zero Supabase egress, zero AI).
// ============================================================================

const INTERACTION_CACHE_PREFIX = "slh_med_interaction_label_v1:"
const EXISTING_FDA_CACHE_PREFIX = "slh_fda_drug_label_v4:"
const INTERACTION_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

export interface InteractionTargetMed {
  id: string
  name: string
  genericName?: string
  drugClass?: string
  dosage?: string
  category?: string
  isPreview: boolean
  savedInteractionsText?: string
}

export interface CachedInteractionLabel {
  savedAt: number
  retrievedDate: string // YYYY-MM-DD
  source: string
  label: OfficialDrugLabel | null
}

export interface InteractionFlag {
  id: string
  medA: string
  medB: string
  medAIsPreview: boolean
  medBIsPreview: boolean
  severity: "contraindication" | "boxed_warning" | "duplicate_ingredient" | "interaction" | "warning"
  section: string
  matchedTerm: string
  excerpt: string
  source: string
  sourceDrug: string
  dailyMedUrl?: string
  retrievedDate: string
}

export interface InteractionCheckResult {
  hasRun: boolean
  checkedAt: string
  medCount: number
  verifiedCount: number
  unverifiedMeds: string[]
  flags: InteractionFlag[]
}

function makeInteractionCacheKey(name: string, genericName?: string): string {
  const n = normalizeMedBaseName(name)
  const g = normalizeMedBaseName(genericName)
  return `${INTERACTION_CACHE_PREFIX}${n}__${g}`
}

function toIsoDate(ts: number): string {
  try {
    return new Date(ts).toISOString().slice(0, 10)
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export function readCachedInteractionLabel(name: string, genericName?: string): CachedInteractionLabel | null {
  if (typeof window === "undefined") return null
  const key = makeInteractionCacheKey(name, genericName)
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw) as CachedInteractionLabel
      if (parsed && typeof parsed.savedAt === "number" && Date.now() - parsed.savedAt <= INTERACTION_CACHE_TTL_MS) {
        return parsed
      }
      localStorage.removeItem(key)
    }
  } catch {
    // ignore storage errors
  }

  // Fallback: check existing 7-day FDA drug label cache from lib/drug-database.ts
  try {
    const cleanN = String(name || "").trim().toLowerCase()
    const cleanG = String(genericName || "").trim().toLowerCase()
    const fdaKey = `${EXISTING_FDA_CACHE_PREFIX}${cleanN}__${cleanG}`
    const rawFda = localStorage.getItem(fdaKey)
    if (rawFda) {
      const parsed = JSON.parse(rawFda) as { savedAt: number; labels: OfficialDrugLabel[] }
      if (parsed && Array.isArray(parsed.labels) && parsed.labels.length > 0) {
        const best = parsed.labels[0]
        const entry: CachedInteractionLabel = {
          savedAt: parsed.savedAt || Date.now(),
          retrievedDate: toIsoDate(parsed.savedAt || Date.now()),
          source: "FDA / DailyMed Official Label",
          label: best,
        }
        writeCachedInteractionLabel(name, genericName, entry)
        return entry
      }
    }
  } catch {
    // ignore
  }
  return null
}

function writeCachedInteractionLabel(name: string, genericName: string | undefined, entry: CachedInteractionLabel) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(makeInteractionCacheKey(name, genericName), JSON.stringify(entry))
  } catch {
    // ignore quota errors
  }
}

async function fetchAndCacheInteractionLabel(med: InteractionTargetMed): Promise<CachedInteractionLabel> {
  const existing = readCachedInteractionLabel(med.name, med.genericName)
  if (existing) return existing

  // Clean lookup name: for "Ibuprofen (Advil, Motrin)", prefer the primary name before parens
  const lookupName = med.name.replace(/\([^)]*\)/g, "").split("/")[0].trim() || med.name
  const res = await fetchOfficialDrugLabels(lookupName, med.genericName || "")
  const best = res.labels && res.labels.length > 0 ? res.labels[0] : null
  const now = Date.now()
  const entry: CachedInteractionLabel = {
    savedAt: now,
    retrievedDate: toIsoDate(now),
    source: "FDA / DailyMed Official Label",
    label: best,
  }
  writeCachedInteractionLabel(med.name, med.genericName, entry)
  return entry
}

const STOP_TERMS = new Set([
  "tablet", "tablets", "capsule", "capsules", "oral", "solution", "liquid", "powder",
  "extended", "release", "delayed", "hcl", "hydrochloride", "sodium", "potassium",
  "calcium", "acetate", "maleate", "tartrate", "sulfate", "phosphate", "citrate",
  "acid", "drug", "drugs", "agent", "agents", "medication", "medications", "medicine",
  "severe", "cold", "flu", "pain", "relief", "plus", "extra", "strength", "multi",
  "symptom", "allergy", "sinus", "nighttime", "daytime", "maximum", "regular",
])

function extractDrugSearchTerms(med: InteractionTargetMed, label: OfficialDrugLabel | null): {
  exactTerms: string[]
  classTerms: string[]
  ingredients: string[]
} {
  const exactSet = new Set<string>()
  const classSet = new Set<string>()
  const ingredientSet = new Set<string>()

  const addExact = (raw?: string) => {
    if (!raw) return
    const parts = raw
      .split(/[,;/+&]|\band\b/i)
      .map((p) => p.replace(/\([^)]*\)/g, " ").replace(/\b\d+(\.\d+)?\s*(mg|mcg|ml|g|%)\b/gi, " ").trim().toLowerCase())
      .filter((p) => p.length >= 4 && !STOP_TERMS.has(p))
    for (const p of parts) {
      exactSet.add(p)
      // Also add first word if it's a salt form like "hydroxyzine hydrochloride"
      const firstWord = p.split(/\s+/)[0]
      if (firstWord && firstWord.length >= 5 && !STOP_TERMS.has(firstWord)) {
        exactSet.add(firstWord)
      }
    }
  }

  // From med name & parenthetical brand aliases
  addExact(med.name)
  const parens = med.name.match(/\(([^)]+)\)/)
  if (parens) addExact(parens[1])
  addExact(med.genericName)

  // From official FDA label + optional saved drugClass
  const classBlobParts = [med.drugClass || ""]
  if (label) {
    if (label.genericName) {
      addExact(label.genericName)
      for (const ing of label.genericName.split(/[,;/+]/)) {
        const clean = ing.trim().toLowerCase().split(/\s+/)[0]
        if (clean && clean.length >= 4 && !STOP_TERMS.has(clean)) {
          ingredientSet.add(clean)
        }
      }
    }
    if (Array.isArray(label.brandNames)) {
      for (const b of label.brandNames.slice(0, 6)) addExact(b)
    }
    classBlobParts.push(
      label.drugClass || "",
      ...(label.pharmClassEpc || []),
      ...(label.pharmClassMoa || []),
      ...(label.pharmClassCs || [])
    )
  }

  // Extract pharmacological class keywords from official FDA label / saved class fields
  const classBlob = classBlobParts.join(" ").toLowerCase()
  if (classBlob.trim()) {
    const knownFdaClassPatterns: Array<{ detect: RegExp; searchTerms: string[] }> = [
      { detect: /nonsteroidal anti-inflammatory|nsaid/i, searchTerms: ["nsaid", "nsaids", "nonsteroidal anti-inflammatory"] },
      { detect: /corticosteroid|glucocorticoid/i, searchTerms: ["corticosteroid", "corticosteroids", "steroid"] },
      { detect: /hmg-coa reductase|statin/i, searchTerms: ["statin", "statins", "hmg-coa reductase"] },
      { detect: /histamine-1|h1 receptor|antihistamine/i, searchTerms: ["antihistamine", "antihistamines", "anticholinergic"] },
      { detect: /opioid|narcotic/i, searchTerms: ["opioid", "opioids", "cns depressant", "sedative"] },
      { detect: /salicylate|aspirin/i, searchTerms: ["salicylate", "salicylates", "aspirin"] },
      { detect: /benzodiazepine|sedative|hypnotic|z-drug|zolpidem/i, searchTerms: ["cns depressant", "sedative", "sedatives", "benzodiazepine"] },
      { detect: /anticoagulant|antiplatelet/i, searchTerms: ["anticoagulant", "anticoagulants", "antiplatelet", "warfarin"] },
      { detect: /ssri|serotonin reuptake/i, searchTerms: ["ssri", "serotonin", "serotonergic"] },
      { detect: /ace inhibitor|angiotensin/i, searchTerms: ["ace inhibitor", "angiotensin"] },
      { detect: /beta-adrenergic blocker|beta blocker/i, searchTerms: ["beta blocker", "beta-blocker"] },
      { detect: /histamine-2|h2 receptor/i, searchTerms: ["h2-receptor", "histamine h2"] },
      { detect: /sympathomimetic|decongestant|adrenergic agonist/i, searchTerms: ["sympathomimetic", "decongestant", "mao inhibitor"] },
    ]
    for (const pat of knownFdaClassPatterns) {
      if (pat.detect.test(classBlob)) {
        for (const t of pat.searchTerms) classSet.add(t)
      }
    }
  }

  return {
    exactTerms: Array.from(exactSet),
    classTerms: Array.from(classSet),
    ingredients: Array.from(ingredientSet),
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function findSentenceMatch(text: string, terms: string[]): { term: string; excerpt: string } | null {
  if (!text || terms.length === 0) return null
  // Split into readable sentences/clauses
  const sentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.length >= 15)

  for (const term of terms) {
    const re = new RegExp(`\\b${escapeRegex(term)}\\b`, "i")
    for (const sentence of sentences) {
      if (re.test(sentence)) {
        const trimmed = sentence.length > 240 ? `${sentence.slice(0, 237).trim()}...` : sentence
        return { term, excerpt: trimmed }
      }
    }
  }
  return null
}

function checkDirection(
  sourceMed: InteractionTargetMed,
  sourceEntry: CachedInteractionLabel | null,
  targetMed: InteractionTargetMed,
  targetTerms: { exactTerms: string[]; classTerms: string[] }
): InteractionFlag | null {
  const label = sourceEntry?.label || null
  const retrievedDate = sourceEntry?.retrievedDate || toIsoDate(Date.now())
  const sourceName = sourceEntry?.source || "FDA / DailyMed Official Label"

  const searchTerms = [...targetTerms.exactTerms, ...targetTerms.classTerms]
  if (searchTerms.length === 0) return null

  const sections: Array<{
    text: string
    severity: InteractionFlag["severity"]
    section: string
  }> = []

  if (label) {
    if (label.contraindicationsText) {
      sections.push({ text: label.contraindicationsText, severity: "contraindication", section: "Contraindications" })
    }
    if (label.boxedWarningText) {
      sections.push({ text: label.boxedWarningText, severity: "boxed_warning", section: "Boxed Warning" })
    }
    if (label.interactionsText) {
      sections.push({ text: label.interactionsText, severity: "interaction", section: "Drug Interactions" })
    }
    if (label.warningsText) {
      sections.push({ text: label.warningsText, severity: "warning", section: "Warnings & Precautions" })
    }
  } else if (sourceMed.savedInteractionsText) {
    sections.push({
      text: sourceMed.savedInteractionsText,
      severity: "interaction",
      section: "Saved Medication Label Interactions",
    })
  }

  for (const sec of sections) {
    const match = findSentenceMatch(sec.text, searchTerms)
    if (match) {
      return {
        id: `${sourceMed.id}__${targetMed.id}__${sec.severity}`,
        medA: sourceMed.name,
        medB: targetMed.name,
        medAIsPreview: sourceMed.isPreview,
        medBIsPreview: targetMed.isPreview,
        severity: sec.severity,
        section: sec.section,
        matchedTerm: match.term,
        excerpt: match.excerpt,
        source: label ? sourceName : "Saved Medication Interactions Field",
        sourceDrug: sourceMed.name,
        dailyMedUrl: label?.dailyMedUrl,
        retrievedDate,
      }
    }
  }

  return null
}

export function analyzePairwiseInteractions(
  meds: InteractionTargetMed[],
  entriesById: Map<string, CachedInteractionLabel | null>
): InteractionCheckResult {
  const flags: InteractionFlag[] = []
  const seenPairs = new Set<string>()
  const unverifiedMeds: string[] = []
  let verifiedCount = 0

  const termsById = new Map<string, ReturnType<typeof extractDrugSearchTerms>>()
  for (const med of meds) {
    const entry = entriesById.get(med.id) || null
    if (entry?.label || med.savedInteractionsText) {
      verifiedCount += 1
    } else {
      unverifiedMeds.push(med.name)
    }
    termsById.set(med.id, extractDrugSearchTerms(med, entry?.label || null))
  }

  for (let i = 0; i < meds.length; i++) {
    for (let j = i + 1; j < meds.length; j++) {
      const a = meds[i]
      const b = meds[j]
      if (normalizeMedBaseName(a.name) === normalizeMedBaseName(b.name)) continue

      const pairKey = [a.id, b.id].sort().join("::")
      if (seenPairs.has(pairKey)) continue

      const entryA = entriesById.get(a.id) || null
      const entryB = entriesById.get(b.id) || null
      const termsA = termsById.get(a.id)!
      const termsB = termsById.get(b.id)!

      // 1. Duplicate active ingredient check (from official FDA genericName)
      const sharedIng = termsA.ingredients.find((ing) => termsB.ingredients.includes(ing))
      if (sharedIng) {
        seenPairs.add(pairKey)
        flags.push({
          id: `${pairKey}__dup`,
          medA: a.name,
          medB: b.name,
          medAIsPreview: a.isPreview,
          medBIsPreview: b.isPreview,
          severity: "duplicate_ingredient",
          section: "Duplicate Active Ingredient",
          matchedTerm: sharedIng,
          excerpt: `Both official FDA labels list "${sharedIng}" as an active ingredient. Taking both together may risk duplicate dosing.`,
          source: "FDA / DailyMed Official Label",
          sourceDrug: `${a.name} & ${b.name}`,
          dailyMedUrl: entryA?.label?.dailyMedUrl || entryB?.label?.dailyMedUrl,
          retrievedDate: entryA?.retrievedDate || entryB?.retrievedDate || toIsoDate(Date.now()),
        })
        continue
      }

      // 2. Check A's official label for B, or B's official label for A
      const flagAB = checkDirection(a, entryA, b, termsB)
      if (flagAB) {
        seenPairs.add(pairKey)
        flags.push(flagAB)
        continue
      }
      const flagBA = checkDirection(b, entryB, a, termsA)
      if (flagBA) {
        seenPairs.add(pairKey)
        flags.push(flagBA)
      }
    }
  }

  const severityRank: Record<InteractionFlag["severity"], number> = {
    contraindication: 0,
    boxed_warning: 1,
    duplicate_ingredient: 2,
    interaction: 3,
    warning: 4,
  }
  flags.sort((x, y) => severityRank[x.severity] - severityRank[y.severity])

  return {
    hasRun: true,
    checkedAt: toIsoDate(Date.now()),
    medCount: meds.length,
    verifiedCount,
    unverifiedMeds,
    flags,
  }
}

function dedupeInteractionMeds(meds: InteractionTargetMed[]): InteractionTargetMed[] {
  const byKey = new Map<string, InteractionTargetMed>()
  for (const med of meds) {
    const base = normalizeMedBaseName(med.name) || med.name.trim().toLowerCase() || med.id
    const existing = byKey.get(base)
    if (!existing) {
      byKey.set(base, med)
    } else if (existing.isPreview && !med.isPreview) {
      byKey.set(base, med)
    }
  }
  return Array.from(byKey.values())
}

/** Synchronous pairwise check using ONLY already-loaded or 30-day cached localStorage labels */
export function runCachedInteractionCheck(meds: InteractionTargetMed[]): InteractionCheckResult {
  const uniqueMeds = dedupeInteractionMeds(meds)
  const map = new Map<string, CachedInteractionLabel | null>()
  for (const med of uniqueMeds) {
    map.set(med.id, readCachedInteractionLabel(med.name, med.genericName))
  }
  return analyzePairwiseInteractions(uniqueMeds, map)
}

/** Full pairwise check: uses 30-day cache first, fetches official FDA/DailyMed labels for uncached meds */
export async function runFullInteractionCheck(meds: InteractionTargetMed[]): Promise<InteractionCheckResult> {
  const uniqueMeds = dedupeInteractionMeds(meds)
  const map = new Map<string, CachedInteractionLabel | null>()
  const queue = [...uniqueMeds]
  const concurrency = 4

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
      const med = queue.shift()
      if (!med) break
      try {
        const entry = await fetchAndCacheInteractionLabel(med)
        map.set(med.id, entry)
      } catch {
        map.set(med.id, null)
      }
    }
  })

  await Promise.all(workers)
  return analyzePairwiseInteractions(uniqueMeds, map)
}

export function makeInteractionPairKey(nameA: string, nameB: string): string {
  const a = normalizeMedBaseName(nameA) || nameA.trim().toLowerCase()
  const b = normalizeMedBaseName(nameB) || nameB.trim().toLowerCase()
  return [a, b].sort().join("::")
}

export function formatPossibleInteractionText(flag: InteractionFlag): string {
  return `Possible interaction: the label for ${flag.sourceDrug} mentions ${flag.matchedTerm}. Ask your pharmacist.`
}

export function doesFlagMatchMedTitle(flag: InteractionFlag, medTitle: string): boolean {
  const target = normalizeMedBaseName(medTitle) || medTitle.trim().toLowerCase()
  if (!target) return false
  const a = normalizeMedBaseName(flag.medA) || flag.medA.trim().toLowerCase()
  const b = normalizeMedBaseName(flag.medB) || flag.medB.trim().toLowerCase()
  return target === a || target === b
}

function getMedTimestampPointsInWindow(med: any, windowStartMs: number, windowEndMs: number): number[] {
  const meta = med?.item_metadata || {}
  const points: number[] = []

  const takenLog = Array.isArray(meta.takenLog) ? meta.takenLog : []
  for (const e of takenLog) {
    const ts = e?.timestamp || e
    if (!ts) continue
    const t = new Date(ts).getTime()
    if (!isNaN(t) && t >= windowStartMs && t <= windowEndMs) {
      points.push(t)
    }
  }

  // Include scheduled slots on active non-as-needed meds (or explicit reminders on as-needed)
  const rems = isMedAsNeeded(meta) ? parseReminderTimes(meta.reminders) : getEffectiveReminderTimes(meta)
  if (rems.length > 0) {
    const startStr = extractDateOnlyStr(meta.startDate)
    const endStr = extractDateOnlyStr(meta.endDate)
    const interval = getDayIntervalFromFrequency(meta.frequency)

    const startD = new Date(windowStartMs)
    const cur = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate(), 0, 0, 0, 0)
    const endD = new Date(windowEndMs)
    const limit = new Date(endD.getFullYear(), endD.getMonth(), endD.getDate(), 23, 59, 59, 999)

    let guard = 0
    while (cur.getTime() <= limit.getTime() && guard < 120) {
      guard++
      const dk = toLocalDateKeyStr(cur)
      const inBounds = (!startStr || dk >= startStr) && (!endStr || dk <= endStr)
      let matchesInterval = true
      if (inBounds && interval > 1 && startStr) {
        const [sy, sm, sd] = startStr.split("-").map(Number)
        const anchor = new Date(sy, (sm || 1) - 1, sd || 1, 0, 0, 0, 0)
        const diffDays = Math.round((cur.getTime() - anchor.getTime()) / 86400000)
        matchesInterval = diffDays >= 0 && diffDays % interval === 0
      }
      if (inBounds && matchesInterval) {
        for (const r of rems) {
          const slotMs = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), r.hh, r.mm, 0, 0).getTime()
          if (slotMs >= windowStartMs && slotMs <= windowEndMs) {
            points.push(slotMs)
          }
        }
      }
      cur.setDate(cur.getDate() + 1)
    }
  }

  return points
}

export interface TakeConfirmationConflict {
  flag: InteractionFlag
  pairKey: string
  partnerMed: any
  relation: "taken" | "scheduled"
  atTimeLabel: string
}

/**
 * Checks whether `targetMed` has an unreviewed interaction flag with any active medication
 * taken in the last 12 hours or scheduled within the next 4 hours.
 */
export function findTakeConfirmationConflict(
  targetMed: any,
  activeMeds: any[],
  flags: InteractionFlag[],
  reviewedMap: Record<string, ReviewedInteractionPair>,
  now: Date = new Date()
): TakeConfirmationConflict | null {
  if (!targetMed || flags.length === 0) return null
  const targetTitle = String(targetMed.title || "")
  const targetNorm = normalizeMedBaseName(targetTitle) || targetTitle.trim().toLowerCase()
  const nowMs = now.getTime()
  const lookback12h = nowMs - 12 * 3600 * 1000
  const lookahead4h = nowMs + 4 * 3600 * 1000

  for (const flag of flags) {
    if (!doesFlagMatchMedTitle(flag, targetTitle)) continue
    const pairKey = makeInteractionPairKey(flag.medA, flag.medB)
    if (reviewedMap[pairKey]) continue

    const partnerNorm =
      (normalizeMedBaseName(flag.medA) || flag.medA.trim().toLowerCase()) === targetNorm
        ? normalizeMedBaseName(flag.medB) || flag.medB.trim().toLowerCase()
        : normalizeMedBaseName(flag.medA) || flag.medA.trim().toLowerCase()

    for (const m of activeMeds) {
      if (!m || m.id === targetMed.id) continue
      const mNorm = normalizeMedBaseName(m.title) || String(m.title || "").trim().toLowerCase()
      if (mNorm !== partnerNorm) continue

      // Check taken in last 12h first
      const takenLog = Array.isArray(m.item_metadata?.takenLog) ? m.item_metadata.takenLog : []
      for (const e of takenLog) {
        const ts = e?.timestamp || e
        if (!ts) continue
        const d = new Date(ts)
        if (!isNaN(d.getTime()) && d.getTime() >= lookback12h && d.getTime() <= nowMs) {
          const atTimeLabel = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
          return { flag, pairKey, partnerMed: m, relation: "taken", atTimeLabel }
        }
      }

      // Check scheduled in next 4h
      const meta = m.item_metadata || {}
      const rems = isMedAsNeeded(meta) ? parseReminderTimes(meta.reminders) : getEffectiveReminderTimes(meta)
      for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset)
        for (const r of rems) {
          const slot = new Date(day.getFullYear(), day.getMonth(), day.getDate(), r.hh, r.mm, 0, 0)
          if (slot.getTime() >= nowMs - 60000 && slot.getTime() <= lookahead4h) {
            const atTimeLabel = slot.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
            return { flag, pairKey, partnerMed: m, relation: "scheduled", atTimeLabel }
          }
        }
      }
    }
  }

  return null
}

/**
 * Returns a map from YYYY-MM-DD to interaction flags where BOTH drugs in the pair
 * are scheduled or taken within 24 hours of each other overlapping that calendar day.
 */
export function findDaysWithInteractionPair(
  activeMeds: any[],
  flags: InteractionFlag[],
  dayKeys: string[]
): Map<string, InteractionFlag[]> {
  const result = new Map<string, InteractionFlag[]>()
  if (flags.length === 0 || dayKeys.length === 0 || activeMeds.length === 0) return result

  const sortedDays = [...dayKeys].sort()
  const firstParts = sortedDays[0].split("-").map(Number)
  const lastParts = sortedDays[sortedDays.length - 1].split("-").map(Number)
  const windowStart = new Date(firstParts[0], firstParts[1] - 1, firstParts[2] - 1, 0, 0, 0, 0).getTime()
  const windowEnd = new Date(lastParts[0], lastParts[1] - 1, lastParts[2] + 1, 23, 59, 59, 999).getTime()

  // Map normalized med name -> sorted timestamp points
  const pointsByMed = new Map<string, number[]>()
  for (const m of activeMeds) {
    const key = normalizeMedBaseName(m.title) || String(m.title || "").trim().toLowerCase()
    if (!key) continue
    const pts = getMedTimestampPointsInWindow(m, windowStart, windowEnd)
    const existing = pointsByMed.get(key) || []
    pointsByMed.set(key, [...existing, ...pts])
  }

  const dayBounds = dayKeys.map((dk) => {
    const [y, mo, d] = dk.split("-").map(Number)
    return {
      dk,
      start: new Date(y, mo - 1, d, 0, 0, 0, 0).getTime(),
      end: new Date(y, mo - 1, d, 23, 59, 59, 999).getTime(),
    }
  })

  for (const flag of flags) {
    const keyA = normalizeMedBaseName(flag.medA) || flag.medA.trim().toLowerCase()
    const keyB = normalizeMedBaseName(flag.medB) || flag.medB.trim().toLowerCase()
    const ptsA = pointsByMed.get(keyA) || []
    const ptsB = pointsByMed.get(keyB) || []
    if (ptsA.length === 0 || ptsB.length === 0) continue

    for (const db of dayBounds) {
      let matched = false
      for (const ta of ptsA) {
        for (const tb of ptsB) {
          if (Math.abs(ta - tb) <= 24 * 3600 * 1000) {
            const minT = Math.min(ta, tb)
            const maxT = Math.max(ta, tb)
            if (maxT >= db.start && minT <= db.end) {
              matched = true
              break
            }
          }
        }
        if (matched) break
      }
      if (matched) {
        const arr = result.get(db.dk) || []
        if (!arr.some((x) => x.id === flag.id)) arr.push(flag)
        result.set(db.dk, arr)
      }
    }
  }

  return result
}
