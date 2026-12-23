// Pure TypeScript catalog & helpers for medication Product Types, Routes, Where applied,
// How much per use, Count in units, Product Drawings, Expiry badges, and Oral-only Pill Box filtering.
// Zero React or Supabase imports so unit tests run directly in Node.

export type ProductDrawingGroup =
  | "oral"
  | "creams_topicals"
  | "sprays_drops"
  | "liquids_other"

export type ProductDrawingId =
  | "round"
  | "oval"
  | "oblong"
  | "capsule"
  | "scored"
  | "square"
  | "diamond"
  | "triangle"
  | "half-moon"
  | "hexagon"
  | "star"
  | "jar"
  | "tube"
  | "tin"
  | "pump-bottle"
  | "foam-can"
  | "spray-bottle"
  | "nasal-spray"
  | "dropper-bottle"
  | "liquid-bottle"
  | "liquid"
  | "spray"
  | "inhaler"
  | "patch"
  | "pen-injector"
  | "syringe"
  | "suppository"
  | "powder-packet"
  | "other"

export interface ProductTypeOption {
  value: string
  label: string
  defaultRoute: string
  defaultDrawing: ProductDrawingId
  defaultUnit: CountUnitId
  isOral: boolean
  supportsWhereApplied: boolean
  defaultAmountPresets?: string[]
}

export type CountUnitId =
  | "pills"
  | "mL"
  | "grams"
  | "oz"
  | "sprays"
  | "pumps"
  | "drops"
  | "applications"
  | "tubes or jars"

export const COUNT_IN_UNITS: Array<{ value: CountUnitId; label: string }> = [
  { value: "pills", label: "pills" },
  { value: "mL", label: "mL" },
  { value: "grams", label: "grams" },
  { value: "oz", label: "oz" },
  { value: "sprays", label: "sprays" },
  { value: "pumps", label: "pumps" },
  { value: "drops", label: "drops" },
  { value: "applications", label: "applications" },
  { value: "tubes or jars", label: "tubes or jars" },
]

export const MED_ROUTE_OPTIONS: string[] = [
  "By mouth",
  "On the skin",
  "In the eye",
  "In the ear",
  "In the nose",
  "Inhaled",
  "On a mucous membrane",
  "Injection",
  "Other",
]

export const WHERE_APPLIED_CHIPS: string[] = [
  "Eyelids",
  "Eyes",
  "Face",
  "Scalp",
  "Ears",
  "Neck",
  "Chest",
  "Back",
  "Abdomen",
  "Underarms",
  "Groin",
  "Genital area",
  "Hands",
  "Feet",
  "Legs",
  "Knees",
  "Whole body",
]

export const AMOUNT_PER_USE_PRESETS: string[] = [
  "thin layer",
  "fingertip amount",
  "1 pump",
  "2 pumps",
  "1 spray",
  "2 sprays",
  "1 drop",
  "2 drops",
  "1 puff",
  "2 puffs",
  "1 tablet",
  "1 capsule",
  "5 mL",
  "10 mL",
]

export const PRODUCT_TYPE_OPTIONS: ProductTypeOption[] = [
  { value: "Tablet", label: "Tablet", defaultRoute: "By mouth", defaultDrawing: "round", defaultUnit: "pills", isOral: true, supportsWhereApplied: false },
  { value: "Capsule", label: "Capsule", defaultRoute: "By mouth", defaultDrawing: "capsule", defaultUnit: "pills", isOral: true, supportsWhereApplied: false },
  { value: "Softgel", label: "Softgel", defaultRoute: "By mouth", defaultDrawing: "oval", defaultUnit: "pills", isOral: true, supportsWhereApplied: false },
  { value: "Chewable", label: "Chewable", defaultRoute: "By mouth", defaultDrawing: "scored", defaultUnit: "pills", isOral: true, supportsWhereApplied: false },
  { value: "Lozenge", label: "Lozenge", defaultRoute: "On a mucous membrane", defaultDrawing: "diamond", defaultUnit: "pills", isOral: true, supportsWhereApplied: false },
  { value: "Dissolving tablet or film", label: "Dissolving tablet or film", defaultRoute: "On a mucous membrane", defaultDrawing: "square", defaultUnit: "pills", isOral: true, supportsWhereApplied: false },
  { value: "Liquid", label: "Liquid", defaultRoute: "By mouth", defaultDrawing: "liquid-bottle", defaultUnit: "mL", isOral: true, supportsWhereApplied: false },
  { value: "Syrup", label: "Syrup", defaultRoute: "By mouth", defaultDrawing: "liquid-bottle", defaultUnit: "mL", isOral: true, supportsWhereApplied: false },
  { value: "Suspension", label: "Suspension", defaultRoute: "By mouth", defaultDrawing: "liquid-bottle", defaultUnit: "mL", isOral: true, supportsWhereApplied: false },
  { value: "Drops (eye)", label: "Drops (eye)", defaultRoute: "In the eye", defaultDrawing: "dropper-bottle", defaultUnit: "drops", isOral: false, supportsWhereApplied: true },
  { value: "Drops (ear)", label: "Drops (ear)", defaultRoute: "In the ear", defaultDrawing: "dropper-bottle", defaultUnit: "drops", isOral: false, supportsWhereApplied: false },
  { value: "Drops (nose)", label: "Drops (nose)", defaultRoute: "In the nose", defaultDrawing: "dropper-bottle", defaultUnit: "drops", isOral: false, supportsWhereApplied: false },
  { value: "Spray (nasal)", label: "Spray (nasal)", defaultRoute: "In the nose", defaultDrawing: "nasal-spray", defaultUnit: "sprays", isOral: false, supportsWhereApplied: false },
  { value: "Spray (mouth or throat)", label: "Spray (mouth or throat)", defaultRoute: "On a mucous membrane", defaultDrawing: "spray-bottle", defaultUnit: "sprays", isOral: false, supportsWhereApplied: false },
  { value: "Spray (skin)", label: "Spray (skin)", defaultRoute: "On the skin", defaultDrawing: "spray-bottle", defaultUnit: "sprays", isOral: false, supportsWhereApplied: true },
  { value: "Inhaler", label: "Inhaler", defaultRoute: "Inhaled", defaultDrawing: "inhaler", defaultUnit: "sprays", isOral: false, supportsWhereApplied: false },
  { value: "Cream", label: "Cream", defaultRoute: "On the skin", defaultDrawing: "jar", defaultUnit: "grams", isOral: false, supportsWhereApplied: true },
  { value: "Ointment", label: "Ointment", defaultRoute: "On the skin", defaultDrawing: "tube", defaultUnit: "grams", isOral: false, supportsWhereApplied: true },
  { value: "Gel", label: "Gel", defaultRoute: "On the skin", defaultDrawing: "tube", defaultUnit: "grams", isOral: false, supportsWhereApplied: true },
  { value: "Lotion", label: "Lotion", defaultRoute: "On the skin", defaultDrawing: "pump-bottle", defaultUnit: "pumps", isOral: false, supportsWhereApplied: true },
  { value: "Foam", label: "Foam", defaultRoute: "On the skin", defaultDrawing: "foam-can", defaultUnit: "applications", isOral: false, supportsWhereApplied: true },
  { value: "Paste", label: "Paste", defaultRoute: "On the skin", defaultDrawing: "tube", defaultUnit: "grams", isOral: false, supportsWhereApplied: true },
  { value: "Shampoo", label: "Shampoo", defaultRoute: "On the skin", defaultDrawing: "pump-bottle", defaultUnit: "applications", isOral: false, supportsWhereApplied: true },
  { value: "Patch", label: "Patch", defaultRoute: "On the skin", defaultDrawing: "patch", defaultUnit: "applications", isOral: false, supportsWhereApplied: true },
  { value: "Powder", label: "Powder", defaultRoute: "By mouth", defaultDrawing: "powder-packet", defaultUnit: "applications", isOral: true, supportsWhereApplied: true },
  { value: "Suppository", label: "Suppository", defaultRoute: "On a mucous membrane", defaultDrawing: "suppository", defaultUnit: "applications", isOral: false, supportsWhereApplied: false },
  { value: "Injection (pen)", label: "Injection (pen)", defaultRoute: "Injection", defaultDrawing: "pen-injector", defaultUnit: "applications", isOral: false, supportsWhereApplied: false },
  { value: "Injection (syringe or vial)", label: "Injection (syringe or vial)", defaultRoute: "Injection", defaultDrawing: "syringe", defaultUnit: "mL", isOral: false, supportsWhereApplied: false },
  { value: "Kit", label: "Kit", defaultRoute: "Other", defaultDrawing: "other", defaultUnit: "applications", isOral: false, supportsWhereApplied: false },
  { value: "Other", label: "Other", defaultRoute: "Other", defaultDrawing: "other", defaultUnit: "pills", isOral: true, supportsWhereApplied: true },
]

export const PRODUCT_DRAWING_GROUPS: Array<{
  id: ProductDrawingGroup
  label: string
  shapes: Array<{ id: ProductDrawingId; label: string }>
}> = [
  {
    id: "oral",
    label: "Oral",
    shapes: [
      { id: "round", label: "Round" },
      { id: "oval", label: "Oval" },
      { id: "oblong", label: "Oblong / Caplet" },
      { id: "capsule", label: "Capsule" },
      { id: "scored", label: "Scored Tablet" },
      { id: "square", label: "Square" },
      { id: "diamond", label: "Diamond" },
      { id: "triangle", label: "Triangle" },
      { id: "half-moon", label: "Half-Moon" },
      { id: "hexagon", label: "Hexagon" },
      { id: "star", label: "Star" },
      { id: "other", label: "Other" },
    ],
  },
  {
    id: "creams_topicals",
    label: "Creams and topicals",
    shapes: [
      { id: "jar", label: "Covered jar" },
      { id: "tube", label: "Tube" },
      { id: "tin", label: "Ointment tin" },
      { id: "pump-bottle", label: "Pump bottle" },
      { id: "foam-can", label: "Foam can" },
    ],
  },
  {
    id: "sprays_drops",
    label: "Sprays and drops",
    shapes: [
      { id: "spray-bottle", label: "Spray bottle" },
      { id: "nasal-spray", label: "Nasal spray" },
      { id: "dropper-bottle", label: "Dropper bottle" },
    ],
  },
  {
    id: "liquids_other",
    label: "Liquids and other",
    shapes: [
      { id: "liquid-bottle", label: "Liquid bottle" },
      { id: "inhaler", label: "Inhaler" },
      { id: "patch", label: "Patch" },
      { id: "pen-injector", label: "Pen injector" },
      { id: "syringe", label: "Syringe" },
      { id: "suppository", label: "Suppository" },
      { id: "powder-packet", label: "Powder packet" },
    ],
  },
]

const PRODUCT_TYPE_MAP = new Map<string, ProductTypeOption>(
  PRODUCT_TYPE_OPTIONS.map((o) => [o.value.toLowerCase(), o])
)

/**
 * Maps legacy Form values (e.g. "Cream/Ointment", "Drops", "Spray") cleanly to canonical Product types.
 * Keeps custom values intact.
 */
export function mapLegacyProductType(raw?: string | null): string {
  const s = String(raw || "").trim()
  if (!s) return ""
  const low = s.toLowerCase()
  if (low === "cream/ointment" || low === "cream / ointment") return "Cream"
  if (low === "drops" || low === "eye drops") return "Drops (eye)"
  if (low === "ear drops") return "Drops (ear)"
  if (low === "nose drops") return "Drops (nose)"
  if (low === "nasal spray") return "Spray (nasal)"
  if (low === "spray") return "Spray (skin)"
  if (low === "injection" || low === "shot") return "Injection (syringe or vial)"
  if (low === "caplet" || low === "oblong") return "Tablet"
  if (low === "sublingual" || low === "odt" || low === "dissolving tablet") return "Dissolving tablet or film"
  const exact = PRODUCT_TYPE_MAP.get(low)
  return exact ? exact.value : s
}

export function getProductTypeInfo(raw?: string | null): ProductTypeOption | null {
  const mapped = mapLegacyProductType(raw)
  if (!mapped) return null
  return PRODUCT_TYPE_MAP.get(mapped.toLowerCase()) || null
}

export function getDefaultRouteForProductType(raw?: string | null): string {
  return getProductTypeInfo(raw)?.defaultRoute || "By mouth"
}

export function getDefaultDrawingForProductType(raw?: string | null): ProductDrawingId {
  return getProductTypeInfo(raw)?.defaultDrawing || "round"
}

export function getDefaultUnitForProductType(raw?: string | null): CountUnitId {
  return getProductTypeInfo(raw)?.defaultUnit || "pills"
}

/**
 * Returns true if the medication is an oral product eligible for automatic Pill Box placement.
 * Topical, eye, ear, nose, inhaled, injected, patch, shampoo, and suppository products return false.
 */
export function isOralProductMed(med: any): boolean {
  const meta = med?.item_metadata || med || {}
  const route = String(meta.route || "").trim().toLowerCase()
  if (route) {
    if (
      route.includes("skin") ||
      route.includes("topical") ||
      route.includes("eye") ||
      route.includes("ear") ||
      route.includes("nose") ||
      route.includes("nasal") ||
      route.includes("inhal") ||
      route.includes("inject") ||
      route.includes("rectal") ||
      route.includes("vaginal")
    ) {
      return false
    }
  }
  const prodInfo = getProductTypeInfo(meta.dosageForm || meta.productType)
  if (prodInfo) {
    return prodInfo.isOral
  }
  const shape = String(meta.pillShape || "").toLowerCase().trim()
  const nonOralShapes = new Set([
    "jar",
    "tube",
    "tin",
    "pump-bottle",
    "foam-can",
    "spray-bottle",
    "nasal-spray",
    "dropper-bottle",
    "inhaler",
    "patch",
    "pen-injector",
    "syringe",
    "suppository",
    "spray",
  ])
  if (nonOralShapes.has(shape)) return false
  return true
}

export function isNonOralProductMeta(meta?: any): boolean {
  return !isOralProductMed({ item_metadata: meta || {} })
}

export function shouldShowWhereApplied(productType?: string | null, route?: string | null): boolean {
  const info = getProductTypeInfo(productType)
  if (info?.supportsWhereApplied) return true
  const r = String(route || "").toLowerCase()
  return r.includes("skin") || r.includes("eye") || r.includes("topical")
}

export function getCountUnitLabel(meta?: any): string {
  const u = String(meta?.countUnit || "").trim()
  if (u) return u
  const info = getProductTypeInfo(meta?.dosageForm || meta?.productType)
  return info?.defaultUnit || "pills"
}

export function formatMedProductSummaryLine(med: any): string {
  const meta = med?.item_metadata || {}
  const productType = mapLegacyProductType(meta.dosageForm || meta.productType)
  const strength = String(meta.dosage || "").trim()
  const typeWithStrength = [productType, strength].filter(Boolean).join(" ")
  const route = String(meta.route || "").trim()
  const whereArr: string[] = Array.isArray(meta.whereApplied)
    ? meta.whereApplied.map((x: any) => String(x).trim()).filter(Boolean)
    : typeof meta.whereApplied === "string" && meta.whereApplied.trim()
      ? [meta.whereApplied.trim()]
      : []
  const whereText = whereArr.join(", ")
  const amountPerUse = String(meta.amountPerUse || "").trim()
  const freq = String(meta.frequency || "").trim()
  const howOften = [amountPerUse, freq].filter(Boolean).join(" ")
  return [typeWithStrength, route, whereText, howOften].filter(Boolean).join(" - ")
}

export interface ExpiryBadgeInfo {
  label: string
  tone: "danger" | "warn" | "ok"
  kind: "expiry" | "discard"
}

export function getExpiryStatusBadges(
  meta: any,
  todayYmd?: string
): ExpiryBadgeInfo[] {
  const badges: ExpiryBadgeInfo[] = []
  const now = new Date()
  const today =
    todayYmd ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`

  const checkDate = (raw: any, kind: "expiry" | "discard", title: string) => {
    const d = String(raw || "").trim().slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return
    if (d < today) {
      badges.push({ label: `${title} expired (${d})`, tone: "danger", kind })
    } else if (d === today) {
      badges.push({ label: `${title} today`, tone: "warn", kind })
    } else {
      const ms =
        Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) -
        Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)))
      const days = Math.round(ms / 86_400_000)
      if (days <= 30) {
        badges.push({ label: `${title} in ${days}d`, tone: "warn", kind })
      }
    }
  }

  checkDate(meta?.expiryDate, "expiry", "Expiry")
  checkDate(meta?.discardAfterOpeningDate, "discard", "Discard after opening")
  return badges
}
