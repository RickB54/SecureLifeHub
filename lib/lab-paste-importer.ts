// Pure TypeScript deterministic Lab Results Paste-Import Engine.
// Zero React/Supabase imports so unit tests execute the real code directly in Node.
// Never logs lab content or patient identifiers.

import type {
  LabConfidence,
  LabDraftPayload,
  LabFlagStatus,
  LabResultRow,
  LabTestAlias,
  LabUploadHints,
} from "./lab-results-types"

export interface LabPastePrefs {
  autoSaveWhenClean: boolean // default ON
  alwaysReviewFirst: boolean // default OFF
  enableAiFallback: boolean // default OFF
}

export const LAB_PASTE_PREFS_LS_KEY = "slh_lab_paste_prefs_v1"

export function getDefaultLabPastePrefs(): LabPastePrefs {
  return {
    autoSaveWhenClean: true,
    alwaysReviewFirst: false,
    enableAiFallback: false,
  }
}

export function loadLabPastePrefs(storage?: Storage | null): LabPastePrefs {
  const s = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!s) return getDefaultLabPastePrefs()
  try {
    const raw = JSON.parse(s.getItem(LAB_PASTE_PREFS_LS_KEY) || "null")
    if (!raw || typeof raw !== "object") return getDefaultLabPastePrefs()
    return { ...getDefaultLabPastePrefs(), ...raw }
  } catch {
    return getDefaultLabPastePrefs()
  }
}

export function saveLabPastePrefs(prefs: LabPastePrefs, storage?: Storage | null): void {
  const s = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!s) return
  try {
    s.setItem(LAB_PASTE_PREFS_LS_KEY, JSON.stringify(prefs))
  } catch {}
}

// ---------- Built-in Synonym Dictionary ----------

interface SynonymDef {
  key: string
  displayName: string
  aliases: string[]
  expectedUnits?: string[]
  plausibleMin?: number
  plausibleMax?: number
}

export const LAB_SYNONYM_DICTIONARY: SynonymDef[] = [
  {
    key: "ldl",
    displayName: "LDL Cholesterol",
    aliases: ["ldl-cholesterol", "ldl cholesterol", "ldl-c", "ldl calc", "ldl cholesterol calc", "ldl cholesterol, calc", "ldl chol calc (nih)", "direct ldl", "ldl"],
    expectedUnits: ["mg/dl", "mmol/l"],
    plausibleMin: 10,
    plausibleMax: 600,
  },
  {
    key: "hdl",
    displayName: "HDL Cholesterol",
    aliases: ["hdl cholesterol", "hdl-cholesterol", "hdl-c", "hdl"],
    expectedUnits: ["mg/dl", "mmol/l"],
    plausibleMin: 5,
    plausibleMax: 200,
  },
  {
    key: "non_hdl",
    displayName: "Non-HDL Cholesterol",
    aliases: ["non hdl cholesterol", "non-hdl cholesterol", "non-hdl-c", "non hdl chol", "cholesterol, non-hdl"],
    expectedUnits: ["mg/dl", "mmol/l"],
    plausibleMin: 20,
    plausibleMax: 700,
  },
  {
    key: "chol_hdl_ratio",
    displayName: "Chol/HDL Ratio",
    aliases: ["chol/hdlc ratio", "chol/hdl ratio", "cholesterol/hdl ratio", "tc/hdl ratio", "chol/hdlc"],
    expectedUnits: ["", "ratio", "calc"],
    plausibleMin: 0.5,
    plausibleMax: 25,
  },
  {
    key: "cholesterol_total",
    displayName: "Cholesterol, Total",
    aliases: ["cholesterol, total", "total cholesterol", "cholesterol"],
    expectedUnits: ["mg/dl", "mmol/l"],
    plausibleMin: 50,
    plausibleMax: 1000,
  },
  {
    key: "triglycerides",
    displayName: "Triglycerides",
    aliases: ["triglycerides", "triglyceride", "trig"],
    expectedUnits: ["mg/dl", "mmol/l"],
    plausibleMin: 15,
    plausibleMax: 5000,
  },
  {
    key: "alt",
    displayName: "ALT",
    aliases: ["alt (sgpt)", "alt sgpt", "alt", "sgpt", "alanine aminotransferase"],
    expectedUnits: ["u/l", "iu/l"],
    plausibleMin: 1,
    plausibleMax: 5000,
  },
  {
    key: "ast",
    displayName: "AST",
    aliases: ["ast (sgot)", "ast sgot", "ast", "sgot", "aspartate aminotransferase"],
    expectedUnits: ["u/l", "iu/l"],
    plausibleMin: 1,
    plausibleMax: 5000,
  },
  {
    key: "egfr_non_aa",
    displayName: "eGFR (Non-African American)",
    aliases: ["egfr if nonafricn am", "egfr if non-african american", "egfr non-african american", "egfr", "estimated gfr"],
    expectedUnits: ["ml/min/1.73m2", "ml/min/1.73"],
    plausibleMin: 2,
    plausibleMax: 200,
  },
  {
    key: "egfr_aa",
    displayName: "eGFR (African American)",
    aliases: ["egfr if africn am", "egfr if african american", "egfr african american"],
    expectedUnits: ["ml/min/1.73m2", "ml/min/1.73"],
    plausibleMin: 2,
    plausibleMax: 200,
  },
  {
    key: "hba1c",
    displayName: "Hemoglobin A1c",
    aliases: ["hemoglobin a1c", "hba1c", "a1c", "glycohemoglobin", "hgba1c", "hemoglobin a1c (hba1c)"],
    expectedUnits: ["%"],
    plausibleMin: 3,
    plausibleMax: 20,
  },
  {
    key: "eag",
    displayName: "Estimated Average Glucose (eAG)",
    aliases: ["eag", "estimated average glucose", "estimated average glucose (eag)", "avg glucose", "eag (mg/dl)"],
    expectedUnits: ["mg/dl"],
    plausibleMin: 40,
    plausibleMax: 600,
  },
  {
    key: "glucose",
    displayName: "Glucose",
    aliases: ["glucose", "glucose, serum", "glucose serum", "fasting glucose", "blood glucose"],
    expectedUnits: ["mg/dl", "mmol/l"],
    plausibleMin: 20,
    plausibleMax: 1000,
  },
  {
    key: "sodium",
    displayName: "Sodium",
    aliases: ["sodium", "sodium, serum", "na"],
    expectedUnits: ["mmol/l", "meq/l"],
    plausibleMin: 100,
    plausibleMax: 180,
  },
  {
    key: "potassium",
    displayName: "Potassium",
    aliases: ["potassium", "potassium, serum", "k"],
    expectedUnits: ["mmol/l", "meq/l"],
    plausibleMin: 1.5,
    plausibleMax: 9,
  },
  {
    key: "chloride",
    displayName: "Chloride",
    aliases: ["chloride", "chloride, serum", "cl"],
    expectedUnits: ["mmol/l", "meq/l"],
    plausibleMin: 60,
    plausibleMax: 140,
  },
  {
    key: "co2",
    displayName: "Carbon Dioxide, Total",
    aliases: ["carbon dioxide, total", "carbon dioxide", "co2", "bicarbonate"],
    expectedUnits: ["mmol/l", "meq/l"],
    plausibleMin: 5,
    plausibleMax: 50,
  },
  {
    key: "calcium",
    displayName: "Calcium",
    aliases: ["calcium", "calcium, serum", "ca"],
    expectedUnits: ["mg/dl"],
    plausibleMin: 4,
    plausibleMax: 20,
  },
  {
    key: "bun",
    displayName: "BUN",
    aliases: ["bun", "urea nitrogen (bun)", "blood urea nitrogen", "urea nitrogen"],
    expectedUnits: ["mg/dl"],
    plausibleMin: 1,
    plausibleMax: 200,
  },
  {
    key: "creatinine",
    displayName: "Creatinine",
    aliases: ["creatinine", "creatinine, serum", "serum creatinine"],
    expectedUnits: ["mg/dl"],
    plausibleMin: 0.1,
    plausibleMax: 25,
  },
  {
    key: "bun_creatinine_ratio",
    displayName: "BUN/Creatinine Ratio",
    aliases: ["bun/creatinine ratio", "bun/creat ratio", "bun creatinine ratio"],
    plausibleMin: 1,
    plausibleMax: 100,
  },
  {
    key: "albumin",
    displayName: "Albumin",
    aliases: ["albumin", "albumin, serum"],
    expectedUnits: ["g/dl"],
    plausibleMin: 1,
    plausibleMax: 8,
  },
  {
    key: "protein_total",
    displayName: "Protein, Total",
    aliases: ["protein, total", "total protein"],
    expectedUnits: ["g/dl"],
    plausibleMin: 2,
    plausibleMax: 14,
  },
  {
    key: "bilirubin_total",
    displayName: "Bilirubin, Total",
    aliases: ["bilirubin, total", "total bilirubin"],
    expectedUnits: ["mg/dl"],
    plausibleMin: 0,
    plausibleMax: 40,
  },
  {
    key: "alkaline_phosphatase",
    displayName: "Alkaline Phosphatase",
    aliases: ["alkaline phosphatase", "alk phos", "alp"],
    expectedUnits: ["u/l", "iu/l"],
    plausibleMin: 5,
    plausibleMax: 3000,
  },
  {
    key: "tsh",
    displayName: "TSH",
    aliases: ["tsh", "thyroid stimulating hormone", "tsh w/reflex to ft4"],
    expectedUnits: ["miu/l", "uiu/ml"],
    plausibleMin: 0.005,
    plausibleMax: 200,
  },
]

// ---------- Sourced Typical Adult Reference Ranges (NEVER invent ranges!) ----------

export interface TypicalRangeDef {
  low: number | null
  high: number | null
  text: string
  unit: string
  source: string
}

export const TYPICAL_ADULT_REFERENCE_RANGES: Record<string, TypicalRangeDef> = {
  // ADA Standards of Care
  hba1c: { low: null, high: 5.6, text: "<5.7", unit: "%", source: "ADA" },
  glucose: { low: 70, high: 99, text: "70-99", unit: "mg/dL", source: "ADA (fasting)" },
  eag: { low: null, high: 117, text: "<117", unit: "mg/dL", source: "ADA" },
  // AHA/ACC & NCEP ATP III Lipid Goals
  cholesterol_total: { low: null, high: 199.9, text: "<200", unit: "mg/dL", source: "AHA/NCEP" },
  ldl: { low: null, high: 99.9, text: "<100", unit: "mg/dL", source: "AHA/NCEP" },
  hdl: { low: 40, high: null, text: ">=40", unit: "mg/dL", source: "AHA/NCEP" },
  triglycerides: { low: null, high: 149.9, text: "<150", unit: "mg/dL", source: "AHA/NCEP" },
  non_hdl: { low: null, high: 129.9, text: "<130", unit: "mg/dL", source: "AHA/NCEP" },
  chol_hdl_ratio: { low: null, high: 5.0, text: "<5.0", unit: "ratio", source: "AHA" },
  // Standard Adult Metabolic Panel
  sodium: { low: 135, high: 146, text: "135-146", unit: "mmol/L", source: "Standard adult" },
  potassium: { low: 3.5, high: 5.3, text: "3.5-5.3", unit: "mmol/L", source: "Standard adult" },
  chloride: { low: 98, high: 110, text: "98-110", unit: "mmol/L", source: "Standard adult" },
  co2: { low: 20, high: 32, text: "20-32", unit: "mmol/L", source: "Standard adult" },
  calcium: { low: 8.6, high: 10.3, text: "8.6-10.3", unit: "mg/dL", source: "Standard adult" },
  bun: { low: 7, high: 25, text: "7-25", unit: "mg/dL", source: "Standard adult" },
  creatinine: { low: 0.76, high: 1.27, text: "0.76-1.27", unit: "mg/dL", source: "Standard adult" },
  egfr_non_aa: { low: 60, high: null, text: ">=60", unit: "mL/min/1.73m2", source: "NKF/KDIGO" },
  albumin: { low: 3.6, high: 5.1, text: "3.6-5.1", unit: "g/dL", source: "Standard adult" },
  protein_total: { low: 6.1, high: 8.1, text: "6.1-8.1", unit: "g/dL", source: "Standard adult" },
  bilirubin_total: { low: 0.2, high: 1.2, text: "0.2-1.2", unit: "mg/dL", source: "Standard adult" },
  alt: { low: 9, high: 46, text: "9-46", unit: "U/L", source: "Standard adult" },
  ast: { low: 10, high: 40, text: "10-40", unit: "U/L", source: "Standard adult" },
}

// ---------- Types for Enhanced Paste Result ----------

export interface ExtractedVitalMeasurement {
  kind: "blood_pressure" | "weight" | "height" | "waist" | "bmi"
  label: string
  value: string
  unit: string
  systolic?: number
  diastolic?: number
  numericValue?: number
  date: string | null
  sourceLines: string[]
}

export interface HeaderAttribution {
  labName: string
  labNameSourceLine: string | null
  dateCollected: string | null
  dateSource: "Collected" | "Received" | "Reported" | "None"
  dateAssumedFrom: "Received" | "Reported" | null
  dateSourceLine: string | null
  dateRejectedReason: string | null
  orderingPhysician: string | null
  physicianSourceLine: string | null
  fasting: boolean | null
  fastingLabel: "Yes" | "No" | "Unknown"
  fastingSourceLine: string | null
}

export interface EnhancedLabRow extends LabResultRow {
  confidence: LabConfidence
  grounded: boolean
  is_typical_range?: boolean
  is_calculated?: boolean
  flag_conflict?: boolean
  range_status?: "in_range" | "out_of_range" | "typical" | "no_range"
  source_line?: string
}

export interface LabPasteReportChecks {
  datePresentOrAssumed: boolean
  atLeastThreeTests: boolean
  noDuplicateTestNames: boolean
  noRowWithoutValue: boolean
  allRowsGroundedAndPlausible: boolean
  allPassed: boolean
  reasons: string[]
}

export interface LabPasteParseResult {
  header: HeaderAttribution
  results: EnhancedLabRow[]
  extractedVitals: ExtractedVitalMeasurement[]
  unparsedLines: string[]
  checks: LabPasteReportChecks
  uncertainRows: EnhancedLabRow[]
  cleanRows: EnhancedLabRow[]
  summaryBanner: string
  derivedA1cAdded: boolean
  draftPayload: LabDraftPayload
}

// ---------- Helper Functions ----------

export function normalizeLabText(raw: string): string {
  return String(raw || "")
    .replace(/\u00a0/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
}

export function stripPatientIdentifiers(lines: string[]): string[] {
  const metaRe =
    /\b(patient\s*name|dob|date\s*of\s*birth|ssn|social\s*security|mrn|account\s*#|accession|specimen\s*id|phone|fax|npi|address|street|apt|zip|gender|sex|age\s*:|ordering\s*physician|ordered\s*by|provider)\b/i
  const emailRe = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
  const phoneRe = /\b\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/
  return lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !metaRe.test(l) && !emailRe.test(l) && !phoneRe.test(l))
}

function parseFlexibleDate(raw: string, todayIso?: string): { iso: string | null; rejectedReason: string | null } {
  const s = raw.trim()
  let y = 0
  let m = 0
  let d = 0

  const isoMatch = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/)
  const usMatch = s.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/)
  const monMatch = s.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/i)

  if (isoMatch) {
    y = Number(isoMatch[1])
    m = Number(isoMatch[2])
    d = Number(isoMatch[3])
  } else if (usMatch) {
    m = Number(usMatch[1])
    d = Number(usMatch[2])
    y = Number(usMatch[3])
    if (y < 100) y += y >= 70 ? 1900 : 2000
  } else if (monMatch) {
    const months: Record<string, number> = {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
      jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    }
    m = months[monMatch[1].slice(0, 3).toLowerCase()] || 0
    d = Number(monMatch[2])
    y = Number(monMatch[3])
  } else {
    return { iso: null, rejectedReason: null }
  }

  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return { iso: null, rejectedReason: "Invalid calendar date" }
  }
  if (y < 1990) {
    return { iso: null, rejectedReason: `Date before 1990 rejected (${y})` }
  }
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  const maxIso = todayIso || new Date().toISOString().slice(0, 10)
  if (iso > maxIso) {
    return { iso: null, rejectedReason: `Future date rejected (${iso})` }
  }
  return { iso, rejectedReason: null }
}

function stripCredentials(name: string): string {
  return name
    .replace(/,?\s*\b(M\.?D\.?|D\.?O\.?|N\.?P\.?|P\.?A\.?-?C?|F\.?N\.?P\.?|A\.?P\.?R\.?N\.?|R\.?N\.?|PH\.?D\.?|F\.?A\.?C\.?P\.?|DR\.?)\b\.?/gi, "")
    .replace(/^Dr\.?\s+/i, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[,;\s]+$/, "")
    .trim()
}

export function parseReferenceRangeString(raw: string): {
  low: number | null
  high: number | null
  normalizedText: string
  qualitativeExpected: string | null
} {
  const s = raw.replace(/\s+/g, " ").trim()
  if (!s) return { low: null, high: null, normalizedText: "", qualitativeExpected: null }

  // Qualitative expected range
  if (/^(negative|non-?reactive|not\s+detected|normal|clear|yellow)$/i.test(s)) {
    return { low: null, high: null, normalizedText: s, qualitativeExpected: s.toLowerCase() }
  }

  // "> OR = 40", ">= 40", ">=40"
  const gte = s.match(/^(?:>|>=|>\s*or\s*=)\s*(\d+(?:\.\d+)?)/i)
  if (gte) {
    return { low: Number(gte[1]), high: null, normalizedText: s, qualitativeExpected: null }
  }

  // "< OR = 5.7", "<= 5.7", "<200", "< 200"
  const lte = s.match(/^(?:<|<=|<\s*or\s*=)\s*(\d+(?:\.\d+)?)/i)
  if (lte) {
    return { low: null, high: Number(lte[1]), normalizedText: s, qualitativeExpected: null }
  }

  // "3.5-5.5" or "0.76 - 1.27"
  const between = s.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/)
  if (between) {
    return {
      low: Number(between[1]),
      high: Number(between[2]),
      normalizedText: `${between[1]}-${between[2]}`,
      qualitativeExpected: null,
    }
  }

  return { low: null, high: null, normalizedText: s, qualitativeExpected: null }
}

function normalizeFlagToken(rawFlag?: string | null): { labFlag: string | null; status: LabFlagStatus | null } {
  const f = String(rawFlag || "").trim().toUpperCase()
  if (!f) return { labFlag: null, status: null }
  if (f === "HH" || f === "LL" || f === "CRITICAL" || f === "CRIT") return { labFlag: f, status: "critical" }
  if (f === "H" || f === "HIGH") return { labFlag: "H", status: "high" }
  if (f === "L" || f === "LOW") return { labFlag: "L", status: "low" }
  if (f === "A" || f === "ABNORMAL" || f === "ABN") return { labFlag: "A", status: "high" }
  return { labFlag: null, status: null }
}

export function resolveSynonym(
  rawName: string,
  userAliases: LabTestAlias[] = []
): { key: string; displayName: string; def?: SynonymDef; matched: boolean } {
  const clean = rawName.trim().toLowerCase().replace(/\s+/g, " ")
  // 1. User learned aliases take priority
  for (const a of userAliases) {
    if (a.alias_name.trim().toLowerCase() === clean) {
      const def = LAB_SYNONYM_DICTIONARY.find((d) => d.key === a.normalized_test_key)
      return { key: a.normalized_test_key, displayName: a.display_name || def?.displayName || rawName.trim(), def, matched: true }
    }
  }
  // 2. Built-in synonym dictionary
  for (const def of LAB_SYNONYM_DICTIONARY) {
    if (def.displayName.toLowerCase() === clean || def.aliases.some((al) => al === clean)) {
      return { key: def.key, displayName: def.displayName, def, matched: true }
    }
  }
  const slug = clean.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "unknown_test"
  return { key: slug, displayName: rawName.trim(), matched: false }
}

const META_LINE_RE =
  /^(patient(\s*name)?|dob|date\s*of\s*birth|sex|gender|age|phone|fax|npi|client\s*#|account\s*#|accession|specimen\s*(id|number)|requisition|page\s+\d+|final\s+report|preliminary\s+report|clia|laboratory\s+director|medical\s+director|performing\s+site|address|street|po\s+box|electronic\s+signature|confidential|test\s+name\s+result|component\s+your\s+value|analyte\s+value)/i

const PANEL_TITLE_RE =
  /^(comprehensive\s+metabolic\s+panel|basic\s+metabolic\s+panel|lipid\s+panel.*|cbc\s+with\s+differential.*|complete\s+blood\s+count.*|urinalysis.*|thyroid\s+panel.*|iron\s+and\s+tibc.*|hepatic\s+function\s+panel|renal\s+function\s+panel|hemoglobin\s+a1c|hba1c)$/i

const QUALITATIVE_VAL_RE =
  /^(positive|negative|detected|not\s+detected|non-?reactive|reactive|trace|yellow|amber|straw|clear|cloudy|turbid|hazy|small|moderate|large|none\s+seen|rare|few|occasional|many|[1-4]\+)$/i

function isStandaloneMeasurementLine(line: string): boolean {
  return /^(waist\s*circumference|height|weight|bmi|body\s*mass\s*index|bp,?\s*systolic|bp,?\s*diastolic|blood\s*pressure|systolic\s*bp|diastolic\s*bp)\b/i.test(
    line.trim()
  )
}

function checkGrounded(normalizedCorpus: string, token: string): boolean {
  const clean = token.trim().toLowerCase().replace(/\s+/g, " ")
  if (!clean) return true
  if (normalizedCorpus.includes(clean)) return true
  // Also allow matching without spaces around punctuation (e.g., "3.5-5.5" vs "3.5 - 5.5")
  const compactCorpus = normalizedCorpus.replace(/\s+/g, "")
  const compactTok = clean.replace(/\s+/g, "")
  return compactCorpus.includes(compactTok)
}

// ---------- Main Paste Parser ----------

export function parseLabPasteReport(
  rawText: string,
  userAliases: LabTestAlias[] = [],
  hints?: LabUploadHints,
  opts?: { todayIso?: string }
): LabPasteParseResult {
  const normalized = normalizeLabText(rawText)
  const corpusLower = normalized.toLowerCase().replace(/\s+/g, " ")
  const rawLines = normalized.split("\n").map((l) => l.trim()).filter(Boolean)

  // 1. Extract Header Fields with source lines
  const header: HeaderAttribution = {
    labName: hints?.labProvider && hints.labProvider !== "Auto-detect" ? hints.labProvider : "Unknown Lab",
    labNameSourceLine: null,
    dateCollected: null,
    dateSource: "None",
    dateAssumedFrom: null,
    dateSourceLine: null,
    dateRejectedReason: null,
    orderingPhysician: null,
    physicianSourceLine: null,
    fasting: null,
    fastingLabel: "Unknown",
    fastingSourceLine: null,
  }

  let dateReceived: { iso: string; line: string } | null = null
  let dateReported: { iso: string; line: string } | null = null

  for (const line of rawLines) {
    // Lab name
    if (!header.labNameSourceLine) {
      if (/\bquest\s+diagnostics\b/i.test(line)) {
        header.labName = "Quest Diagnostics"
        header.labNameSourceLine = line
      } else if (/\blabcorp\b/i.test(line)) {
        header.labName = "LabCorp"
        header.labNameSourceLine = line
      } else if (/\bmychart\b/i.test(line)) {
        header.labName = "MyChart Portal"
        header.labNameSourceLine = line
      } else if (/\b(hospital|medical\s+center|clinic|health\s+system|diagnostics|laboratory)\b/i.test(line) && line.length <= 80 && !/\b(director|address|site)\b/i.test(line)) {
        header.labName = line.replace(/\s{2,}/g, " ").trim()
        header.labNameSourceLine = line
      }
    }

    // Dates
    if (!header.dateCollected && /\b(date\s*collected|collection\s*date|specimen\s*collected|date\s*of\s*service|collected)\b/i.test(line)) {
      const parsed = parseFlexibleDate(line, opts?.todayIso)
      if (parsed.iso) {
        header.dateCollected = parsed.iso
        header.dateSource = "Collected"
        header.dateSourceLine = line
      } else if (parsed.rejectedReason) {
        header.dateRejectedReason = parsed.rejectedReason
      }
    }
    if (!dateReceived && /\b(date\s*received|received)\b/i.test(line)) {
      const parsed = parseFlexibleDate(line, opts?.todayIso)
      if (parsed.iso) dateReceived = { iso: parsed.iso, line }
      else if (parsed.rejectedReason && !header.dateRejectedReason) header.dateRejectedReason = parsed.rejectedReason
    }
    if (!dateReported && /\b(date\s*reported|reported)\b/i.test(line)) {
      const parsed = parseFlexibleDate(line, opts?.todayIso)
      if (parsed.iso) dateReported = { iso: parsed.iso, line }
      else if (parsed.rejectedReason && !header.dateRejectedReason) header.dateRejectedReason = parsed.rejectedReason
    }

    // Ordering Physician
    if (!header.orderingPhysician) {
      const physMatch = line.match(/\b(?:ordering\s*physician|ordering\s*provider|ordered\s*by|physician|provider)\s*[:\-]?\s*(.+)$/i)
      if (physMatch && physMatch[1]) {
        const cleaned = stripCredentials(physMatch[1].split(/\s{2,}|\t|NPI/i)[0] || "")
        if (cleaned.length >= 2) {
          header.orderingPhysician = cleaned
          header.physicianSourceLine = line
        }
      }
    }

    // Fasting
    if (header.fasting === null) {
      const fMatch = line.match(/\bfasting\s*[:\-]?\s*(yes|no|y|n)\b/i)
      if (fMatch) {
        const yes = /^y/i.test(fMatch[1])
        header.fasting = yes
        header.fastingLabel = yes ? "Yes" : "No"
        header.fastingSourceLine = line
      } else if (/^fasting$/i.test(line) || /\bstatus\s*:\s*fasting\b/i.test(line)) {
        header.fasting = true
        header.fastingLabel = "Yes"
        header.fastingSourceLine = line
      }
    }
  }

  // Fallback date: Received -> Reported (never today silently!)
  if (!header.dateCollected) {
    if (dateReceived) {
      header.dateCollected = dateReceived.iso
      header.dateSource = "Received"
      header.dateAssumedFrom = "Received"
      header.dateSourceLine = dateReceived.line
    } else if (dateReported) {
      header.dateCollected = dateReported.iso
      header.dateSource = "Reported"
      header.dateAssumedFrom = "Reported"
      header.dateSourceLine = dateReported.line
    }
  }

  // 2. Extract Measurements (Vitals — NEVER lab tests!)
  let heightFt: number | null = null
  let heightIn: number | null = null
  const heightLines: string[] = []
  let bpSys: number | null = null
  let bpDia: number | null = null
  const bpLines: string[] = []
  const extractedVitals: ExtractedVitalMeasurement[] = []
  const nonMeasurementLines: string[] = []

  for (const line of rawLines) {
    if (isStandaloneMeasurementLine(line)) {
      const numMatch = line.match(/(\d+(?:\.\d+)?)\s*(?:in|ft|lbs?|lb|kg|mmhg|%)?\s*$/i)
      if (/^height\s*\(?ft\)?/i.test(line) && numMatch) {
        heightFt = Number(numMatch[1])
        heightLines.push(line)
        continue
      }
      if (/^height\s*\(?in\)?/i.test(line) && numMatch) {
        heightIn = Number(numMatch[1])
        heightLines.push(line)
        continue
      }
      if (/^bp,?\s*systolic|^systolic\s*bp/i.test(line) && numMatch) {
        bpSys = Math.round(Number(numMatch[1]))
        bpLines.push(line)
        continue
      }
      if (/^bp,?\s*diastolic|^diastolic\s*bp/i.test(line) && numMatch) {
        bpDia = Math.round(Number(numMatch[1]))
        bpLines.push(line)
        continue
      }
      const bpCombined = line.match(/(?:blood\s*pressure|bp)\D*(\d{2,3})\s*\/\s*(\d{2,3})/i)
      if (bpCombined) {
        bpSys = Number(bpCombined[1])
        bpDia = Number(bpCombined[2])
        bpLines.push(line)
        continue
      }
      if (/^weight/i.test(line) && numMatch) {
        const unit = /\bkg\b/i.test(line) ? "kg" : "lbs"
        extractedVitals.push({
          kind: "weight",
          label: "Weight",
          value: `${numMatch[1]} ${unit}`,
          unit,
          numericValue: Number(numMatch[1]),
          date: header.dateCollected,
          sourceLines: [line],
        })
        continue
      }
      if (/^waist/i.test(line) && numMatch) {
        const unit = /\bcm\b/i.test(line) ? "cm" : "in"
        extractedVitals.push({
          kind: "waist",
          label: "Waist Circumference",
          value: `${numMatch[1]} ${unit}`,
          unit,
          numericValue: Number(numMatch[1]),
          date: header.dateCollected,
          sourceLines: [line],
        })
        continue
      }
      if (/^(bmi|body\s*mass\s*index)/i.test(line) && numMatch) {
        extractedVitals.push({
          kind: "bmi",
          label: "BMI",
          value: numMatch[1],
          unit: "kg/m2",
          numericValue: Number(numMatch[1]),
          date: header.dateCollected,
          sourceLines: [line],
        })
        continue
      }
      continue
    }
    nonMeasurementLines.push(line)
  }

  if (heightFt !== null || heightIn !== null) {
    const ft = heightFt || 0
    const inches = heightIn || 0
    extractedVitals.push({
      kind: "height",
      label: "Height",
      value: `${ft} ft ${inches} in`,
      unit: "ft/in",
      numericValue: ft * 12 + inches,
      date: header.dateCollected,
      sourceLines: heightLines,
    })
  }
  if (bpSys !== null && bpDia !== null) {
    extractedVitals.push({
      kind: "blood_pressure",
      label: "Blood Pressure",
      value: `${bpSys}/${bpDia}`,
      unit: "mmHg",
      systolic: bpSys,
      diastolic: bpDia,
      date: header.dateCollected,
      sourceLines: bpLines,
    })
  }

  // 3. Parse Lab Rows (preserving panel titles without swallowing same-named tests like HEMOGLOBIN A1c!)
  let currentPanel = "General"
  const results: EnhancedLabRow[] = []
  const unparsedLines: string[] = []

  const numericRowRe =
    /^([A-Za-z0-9][A-Za-z0-9\s,./()%-]{1,65}?)\s+(?:(\b[<>]=?)\s*)?(\d+(?:\.\d+)?)\s*(?:(HH|LL|H|L|A|High|Low|Abnormal|Critical)\b)?\s*([a-zA-Z%/][a-zA-Z0-9/^.*%()-]{0,18})?\s*((?:(?:<|>|<=|>=|<\s*OR\s*=|>\s*OR\s*=)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?|Negative|Not\s+Estab\.?))?\s*(HH|LL|H|L|A|High|Low|Abnormal|Critical)?$/i

  const qualRowRe =
    /^([A-Za-z][A-Za-z0-9\s,./()%-]{1,55}?)\s+(Positive|Negative|Detected|Not\s+detected|Non-?reactive|Reactive|Trace|Yellow|Amber|Straw|Clear|Cloudy|Turbid|Hazy|Small|Moderate|Large|[1-4]\+)(?:\s+(Negative|Normal|Clear|Yellow))?(?:\s+(H|L|A|Abnormal|High|Low))?$/i

  for (let i = 0; i < nonMeasurementLines.length; i++) {
    const line = nonMeasurementLines[i]
    if (META_LINE_RE.test(line)) continue
    // Skip header lines we already captured
    if (
      line === header.labNameSourceLine ||
      line === header.dateSourceLine ||
      line === header.physicianSourceLine ||
      line === header.fastingSourceLine
    ) {
      continue
    }

    // Check if line is a standalone panel title (no numeric/qualitative value on it)
    const hasValueOnLine = /\d+(?:\.\d+)?/.test(line.replace(/a1c|b12|d3|t3|t4|co2|non-?hdl|1\.73m2/gi, "")) || QUALITATIVE_VAL_RE.test(line.split(/\s+/).pop() || "")
    if (PANEL_TITLE_RE.test(line) && !hasValueOnLine) {
      currentPanel = line.replace(/\s{2,}/g, " ").trim()
      continue
    }

    // Check wrapped range/unit on next line (e.g. "Reference Range: <200 mg/dL" or "> OR = 40 mg/dL")
    let nextLineConsumed = false
    const nextLine = nonMeasurementLines[i + 1] || ""
    const wrappedRangeMatch = nextLine.match(
      /^(?:reference\s*range|ref\.?\s*range|standard\s*range)?\s*[:\-]?\s*((?:<|>|<=|>=|<\s*OR\s*=|>\s*OR\s*=)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?|Negative)\s*([a-zA-Z%/][a-zA-Z0-9/^.*%()-]{0,16})?\s*(HH|LL|H|L|A|High|Low|Abnormal|Critical)?$/i
    )

    // Try qualitative row first
    const qMatch = line.match(qualRowRe)
    if (qMatch) {
      const rawName = qMatch[1].trim()
      const valText = qMatch[2].trim()
      const refText = (qMatch[3] || (wrappedRangeMatch ? wrappedRangeMatch[1] : "") || "").trim()
      if (!qMatch[3] && wrappedRangeMatch) nextLineConsumed = true
      const printedFlag = normalizeFlagToken(qMatch[4] || (wrappedRangeMatch ? wrappedRangeMatch[3] : null))

      const syn = resolveSynonym(rawName, userAliases)
      let status: LabFlagStatus = printedFlag.status || "normal"
      if (!printedFlag.status) {
        if (refText && refText.toLowerCase() === "negative") {
          status = valText.toLowerCase() === "negative" ? "normal" : "high"
        } else if (!refText) {
          status = /^(positive|detected|reactive|trace|[1-4]\+)$/i.test(valText) ? "high" : "needs_review"
        }
      }

      const grounded = checkGrounded(corpusLower, valText) && (!refText || checkGrounded(corpusLower, refText))
      results.push({
        test_name: syn.displayName,
        normalized_test_key: syn.key,
        panel_name: currentPanel,
        value_numeric: null,
        value_text: valText,
        comparator: null,
        unit: "",
        reference_low: null,
        reference_high: null,
        reference_text: refText,
        lab_flag: printedFlag.labFlag,
        flag_status: grounded ? status : "needs_review",
        is_borderline: false,
        previous_value: null,
        previous_date: null,
        notes: null,
        is_narrative: true,
        source_kind: "report",
        date_collected: header.dateCollected,
        is_unmapped: !syn.matched,
        confidence: grounded ? "high" : "low",
        grounded,
        range_status: refText ? (status === "normal" ? "in_range" : "out_of_range") : "no_range",
        review_reason: !grounded ? "Value not grounded in pasted text" : !refText && status === "needs_review" ? "No reference range" : null,
        source_line: line,
      })
      if (nextLineConsumed) i++
      continue
    }

    // Try numeric row
    const nMatch = line.match(numericRowRe)
    if (nMatch) {
      const rawName = nMatch[1].trim()
      if (META_LINE_RE.test(rawName) || isStandaloneMeasurementLine(rawName)) continue

      const compRaw = nMatch[2] || ""
      const numStr = nMatch[3]
      const numVal = Number(numStr)
      const valText = compRaw ? `${compRaw}${numStr}` : numStr
      const comparator: "<" | ">" | null = compRaw.startsWith("<") ? "<" : compRaw.startsWith(">") ? ">" : null
      const flagBefore = nMatch[4]
      const unitRaw = (nMatch[5] || (wrappedRangeMatch ? wrappedRangeMatch[2] : "") || "").trim()
      const refRaw = (nMatch[6] || (wrappedRangeMatch ? wrappedRangeMatch[1] : "") || "").trim()
      const flagAfter = nMatch[7] || (wrappedRangeMatch ? wrappedRangeMatch[3] : null)
      if (!nMatch[6] && wrappedRangeMatch) nextLineConsumed = true

      const syn = resolveSynonym(rawName, userAliases)
      const printed = normalizeFlagToken(flagBefore || flagAfter)
      const parsedRef = parseReferenceRangeString(refRaw)

      let refLow = parsedRef.low
      let refHigh = parsedRef.high
      let refText = parsedRef.normalizedText
      let isTypical = false
      let rangeStatus: "in_range" | "out_of_range" | "typical" | "no_range" = "no_range"

      // Missing range -> check sourced adult typical range dictionary (NEVER mark "Normal" without lab range!)
      if (refLow === null && refHigh === null && !refText) {
        const typ = TYPICAL_ADULT_REFERENCE_RANGES[syn.key]
        if (typ) {
          refLow = typ.low
          refHigh = typ.high
          refText = `Typical range (not from your lab): ${typ.text} ${typ.unit} (${typ.source})`
          isTypical = true
          rangeStatus = "typical"
        } else {
          rangeStatus = "no_range"
        }
      }

      // Compute flag from value vs range
      let computedStatus: LabFlagStatus | null = null
      if (!isTypical && (refLow !== null || refHigh !== null)) {
        if (refHigh !== null && numVal > refHigh) computedStatus = "high"
        else if (refLow !== null && numVal < refLow) computedStatus = "low"
        else computedStatus = "normal"
        rangeStatus = computedStatus === "normal" ? "in_range" : "out_of_range"
      }

      let finalStatus: LabFlagStatus
      let flagConflict = false
      let reviewReason: string | null = null

      if (printed.status) {
        finalStatus = printed.status
        if (
          computedStatus &&
          computedStatus !== "normal" &&
          printed.status !== "critical" &&
          computedStatus !== printed.status
        ) {
          flagConflict = true
          reviewReason = `Printed flag (${printed.labFlag}) disagrees with computed range — please check`
        } else if (computedStatus === "normal" && (printed.status === "high" || printed.status === "low")) {
          flagConflict = true
          reviewReason = `Printed flag (${printed.labFlag}) disagrees with computed range — please check`
        }
      } else if (computedStatus) {
        finalStatus = computedStatus
      } else {
        // NEVER mark "Normal" without a real lab range!
        finalStatus = "needs_review"
        reviewReason = isTypical ? "Typical range only (not printed on your lab)" : "No reference range printed"
      }

      // Grounding check against normalized pasted text
      const grounded =
        checkGrounded(corpusLower, numStr) &&
        (!unitRaw || checkGrounded(corpusLower, unitRaw)) &&
        (!refRaw || checkGrounded(corpusLower, refRaw))

      // Plausibility check per analyte
      let plausible = true
      if (syn.def?.plausibleMin !== undefined && numVal < syn.def.plausibleMin) plausible = false
      if (syn.def?.plausibleMax !== undefined && numVal > syn.def.plausibleMax) plausible = false
      if (!plausible) {
        finalStatus = "needs_review"
        reviewReason = `Value ${numVal} outside plausible bounds for ${syn.displayName}`
      }
      if (!grounded) {
        finalStatus = "needs_review"
        reviewReason = "Extracted value/unit/range not found in pasted text"
      }

      const confidence: LabConfidence =
        !grounded || !plausible ? "low" : flagConflict || !syn.matched ? "medium" : "high"

      results.push({
        test_name: syn.displayName,
        normalized_test_key: syn.key,
        panel_name: currentPanel,
        value_numeric: numVal,
        value_text: valText,
        comparator,
        unit: unitRaw,
        reference_low: refLow,
        reference_high: refHigh,
        reference_text: refText,
        lab_flag: printed.labFlag,
        flag_status: finalStatus,
        is_borderline: false,
        previous_value: null,
        previous_date: null,
        notes: flagConflict ? "Check: printed flag differs from range" : null,
        is_narrative: false,
        source_kind: "report",
        date_collected: header.dateCollected,
        is_unmapped: !syn.matched,
        confidence,
        grounded,
        is_typical_range: isTypical,
        flag_conflict: flagConflict,
        range_status: rangeStatus,
        review_reason: reviewReason,
        source_line: line,
      })
      if (nextLineConsumed) i++
      continue
    }

    unparsedLines.push(line)
  }

  // 4. Derived value: if eAG is printed and Hemoglobin A1c is missing, calculate A1c = (eAG + 46.7) / 28.7
  let derivedA1cAdded = false
  const hasA1c = results.some((r) => r.normalized_test_key === "hba1c")
  const eagRow = results.find((r) => r.normalized_test_key === "eag" && r.value_numeric !== null)
  if (!hasA1c && eagRow && eagRow.value_numeric !== null) {
    const calcA1c = Math.round(((eagRow.value_numeric + 46.7) / 28.7) * 10) / 10
    const adaRef = TYPICAL_ADULT_REFERENCE_RANGES.hba1c
    const flagStatus: LabFlagStatus = calcA1c >= 5.7 ? "high" : "needs_review"
    results.push({
      test_name: "Hemoglobin A1c (calculated from eAG)",
      normalized_test_key: "hba1c",
      panel_name: eagRow.panel_name,
      value_numeric: calcA1c,
      value_text: String(calcA1c),
      comparator: null,
      unit: "%",
      reference_low: adaRef.low,
      reference_high: adaRef.high,
      reference_text: `Typical range (not from your lab): ${adaRef.text} ${adaRef.unit} (${adaRef.source})`,
      lab_flag: calcA1c >= 5.7 ? "H" : null,
      flag_status: flagStatus,
      is_borderline: false,
      previous_value: null,
      previous_date: null,
      notes: `Calculated from eAG (${eagRow.value_numeric} mg/dL) using ADA formula A1c = (eAG + 46.7) / 28.7`,
      is_narrative: false,
      source_kind: "report",
      date_collected: header.dateCollected,
      confidence: "high",
      grounded: true,
      is_typical_range: true,
      is_calculated: true,
      range_status: "typical",
      review_reason: null,
    })
    derivedA1cAdded = true
  }

  // 5. Report-level validation checks
  const reasons: string[] = []
  const datePresentOrAssumed = Boolean(header.dateCollected)
  if (!datePresentOrAssumed) {
    reasons.push(header.dateRejectedReason || "Collection date missing")
  }
  const atLeastThreeTests = results.length >= 3
  if (!atLeastThreeTests) {
    reasons.push(`Only ${results.length} test(s) parsed (minimum 3 for auto-save)`)
  }
  const seenKeys = new Set<string>()
  let hasDupes = false
  for (const r of results) {
    if (seenKeys.has(r.normalized_test_key)) {
      hasDupes = true
      break
    }
    seenKeys.add(r.normalized_test_key)
  }
  const noDuplicateTestNames = !hasDupes
  if (hasDupes) reasons.push("Duplicate test names detected")

  const noRowWithoutValue = results.every((r) => Boolean(r.value_text && r.value_text.trim()))
  if (!noRowWithoutValue) reasons.push("One or more rows missing a value")

  const uncertainRows = results.filter(
    (r) =>
      !r.grounded ||
      r.confidence === "low" ||
      Boolean(r.flag_conflict) ||
      (r.flag_status === "needs_review" && !r.is_typical_range)
  )
  const cleanRows = results.filter((r) => !uncertainRows.includes(r))
  const allRowsGroundedAndPlausible = uncertainRows.length === 0
  if (!allRowsGroundedAndPlausible) {
    reasons.push(`${uncertainRows.length} row(s) need a quick look`)
  }

  const allPassed =
    datePresentOrAssumed &&
    atLeastThreeTests &&
    noDuplicateTestNames &&
    noRowWithoutValue &&
    allRowsGroundedAndPlausible &&
    !header.dateAssumedFrom

  const checks: LabPasteReportChecks = {
    datePresentOrAssumed,
    atLeastThreeTests,
    noDuplicateTestNames,
    noRowWithoutValue,
    allRowsGroundedAndPlausible,
    allPassed,
    reasons,
  }

  const dateDisplay = header.dateCollected
    ? `${header.dateCollected} (from ${header.dateAssumedFrom ? `assumed ${header.dateAssumedFrom}` : header.dateSource})`
    : "Missing"
  const summaryBanner = `Auto-filled: Lab ${header.labName}, Date ${dateDisplay}, Physician ${header.orderingPhysician || "Unknown"}, Fasting ${header.fastingLabel}.${
    uncertainRows.length > 0 ? ` Needs a look: ${uncertainRows.length} row${uncertainRows.length === 1 ? "" : "s"}.` : " All checks passed."
  }${derivedA1cAdded ? " Includes calculated A1c from eAG." : ""}`

  const draftPayload: LabDraftPayload = {
    report: {
      lab_name: header.labName,
      patient_name: null,
      dob: null,
      specimen_id: null,
      ordering_physician: header.orderingPhysician,
      date_collected: header.dateCollected,
      date_received: header.dateAssumedFrom === "Received" ? header.dateCollected : null,
      date_reported: header.dateAssumedFrom === "Reported" ? header.dateCollected : null,
      fasting: header.fasting,
      report_type: hints?.reportType && hints.reportType !== "Auto-detect" ? hints.reportType : "Pasted Report",
      extraction_confidence: allPassed ? "high" : uncertainRows.length <= 2 ? "medium" : "low",
    },
    results,
    needs_retake: results.length === 0,
    retake_reason: results.length === 0 ? "No lab result rows could be parsed from the pasted text." : null,
  }

  return {
    header,
    results,
    extractedVitals,
    unparsedLines,
    checks,
    uncertainRows,
    cleanRows,
    summaryBanner,
    derivedA1cAdded,
    draftPayload,
  }
}
