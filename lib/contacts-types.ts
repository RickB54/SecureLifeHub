export type ContactType = "personal" | "business"

export interface LabeledValue {
  label: string
  value: string
}

export interface ContactAddress {
  label: string
  street: string
  street2?: string
  city: string
  state: string
  postalCode: string
  country: string
}

export interface ContactCategory {
  id: string
  user_id: string
  name: string
  color?: string | null
  created_at: string
  updated_at: string
}

export interface ContactListItem {
  id: string
  user_id: string
  contact_type: ContactType
  display_name: string
  first_name?: string | null
  last_name?: string | null
  company?: string | null
  job_title?: string | null
  primary_phone?: string | null
  primary_email?: string | null
  photo_thumb?: string | null
  is_favorite: boolean
  category_ids: string[]
  deleted_at?: string | null
  import_batch_id?: string | null
  created_at: string
  updated_at: string
}

export interface ContactFull extends ContactListItem {
  prefix?: string | null
  middle_name?: string | null
  suffix?: string | null
  phonetic_first?: string | null
  phonetic_middle?: string | null
  phonetic_last?: string | null
  nickname?: string | null
  file_as?: string | null
  department?: string | null
  phones: LabeledValue[]
  emails: LabeledValue[]
  addresses: ContactAddress[]
  websites: LabeledValue[]
  birthday?: string | null // YYYY-MM-DD when year is known; NULL when year is omitted
  other_dates: LabeledValue[]
  relationships: LabeledValue[]
  custom_fields: LabeledValue[]
  notes?: string | null
  search_text?: string
}

export interface ContactDraft {
  contact_type: ContactType
  prefix?: string | null
  first_name?: string | null
  middle_name?: string | null
  last_name?: string | null
  suffix?: string | null
  phonetic_first?: string | null
  phonetic_middle?: string | null
  phonetic_last?: string | null
  nickname?: string | null
  file_as?: string | null
  company?: string | null
  job_title?: string | null
  department?: string | null
  photo_thumb?: string | null
  phones: LabeledValue[]
  emails: LabeledValue[]
  addresses: ContactAddress[]
  websites: LabeledValue[]
  birthday?: string | null // YYYY-MM-DD (full date)
  birthday_no_year?: string | null // --MM-DD (stored inside other_dates as __birthday_no_year__)
  other_dates: LabeledValue[]
  relationships: LabeledValue[]
  custom_fields: LabeledValue[]
  notes?: string | null
  category_ids: string[]
  category_names?: string[] // used during import/export before mapping to UUIDs
  is_favorite: boolean
}

export interface ContactImportBatchSummary {
  id: string
  source_format: "google_csv" | "outlook_csv" | "vcard" | "json"
  file_name?: string | null
  added_count: number
  merged_count: number
  skipped_count: number
  undone_at?: string | null
  created_at: string
}

export type ContactSortBy =
  | "first_name"
  | "last_name"
  | "company"
  | "category"
  | "created_at"
  | "updated_at"

export const BIRTHDAY_NO_YEAR_LABEL = "__birthday_no_year__"

export function normalizeDigits(raw?: string | null): string {
  return String(raw || "").replace(/\D+/g, "")
}

export function normalizeEmail(raw?: string | null): string {
  return String(raw || "").trim().toLowerCase()
}

export function parseBirthdayInput(raw?: string | null): {
  birthdayDate: string | null
  birthdayNoYear: string | null
} {
  const s = String(raw || "").trim()
  if (!s) return { birthdayDate: null, birthdayNoYear: null }

  // Yearless formats: --MM-DD, --MMDD, MM-DD, MM/DD
  let m = s.match(/^--(\d{2})-?(\d{2})$/)
  if (m) {
    const mm = Number(m[1])
    const dd = Number(m[2])
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return { birthdayDate: null, birthdayNoYear: `--${m[1]}-${m[2]}` }
    }
  }
  m = s.match(/^(\d{1,2})[/-](\d{1,2})$/)
  if (m) {
    const mm = Number(m[1])
    const dd = Number(m[2])
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return {
        birthdayDate: null,
        birthdayNoYear: `--${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
      }
    }
  }

  // Full date formats: YYYY-MM-DD, YYYYMMDD, YYYY/MM/DD
  m = s.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/)
  if (m) {
    const yyyy = Number(m[1])
    const mm = Number(m[2])
    const dd = Number(m[3])
    if (yyyy >= 1850 && yyyy <= 2150 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return { birthdayDate: `${m[1]}-${m[2]}-${m[3]}`, birthdayNoYear: null }
    }
  }

  // US date: M/D/YYYY
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (m) {
    const mm = Number(m[1])
    const dd = Number(m[2])
    const yyyy = Number(m[3])
    if (yyyy >= 1850 && yyyy <= 2150 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return {
        birthdayDate: `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
        birthdayNoYear: null,
      }
    }
  }

  return { birthdayDate: null, birthdayNoYear: null }
}

export function getBirthdayNoYearFromOtherDates(otherDates?: LabeledValue[] | null): string | null {
  if (!Array.isArray(otherDates)) return null
  const found = otherDates.find((d) => d?.label === BIRTHDAY_NO_YEAR_LABEL && d?.value)
  return found ? String(found.value).trim() : null
}

export function getVisibleOtherDates(otherDates?: LabeledValue[] | null): LabeledValue[] {
  if (!Array.isArray(otherDates)) return []
  return otherDates.filter((d) => d && d.label !== BIRTHDAY_NO_YEAR_LABEL && (d.label || d.value))
}

export function mergeBirthdayNoYearIntoOtherDates(
  otherDates: LabeledValue[] | null | undefined,
  birthdayNoYear: string | null | undefined
): LabeledValue[] {
  const clean = getVisibleOtherDates(otherDates)
  const parsed = birthdayNoYear ? parseBirthdayInput(birthdayNoYear).birthdayNoYear : null
  if (parsed) {
    return [...clean, { label: BIRTHDAY_NO_YEAR_LABEL, value: parsed }]
  }
  return clean
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function formatBirthdayDisplay(
  birthday?: string | null,
  otherDates?: LabeledValue[] | null,
  birthdayNoYearOverride?: string | null
): { raw: string | null; display: string | null; hasYear: boolean; year: string; month: string; day: string } {
  if (birthday && /^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
    const [y, m, d] = birthday.split("-")
    const mIdx = Number(m) - 1
    return {
      raw: birthday,
      display: `${MONTH_NAMES[mIdx] || m} ${Number(d)}, ${y}`,
      hasYear: true,
      year: y,
      month: m,
      day: d,
    }
  }
  const noYear = birthdayNoYearOverride ?? getBirthdayNoYearFromOtherDates(otherDates)
  if (noYear && /^--\d{2}-\d{2}$/.test(noYear)) {
    const [, m, d] = noYear.match(/^--(\d{2})-(\d{2})$/) || []
    const mIdx = Number(m) - 1
    return {
      raw: noYear,
      display: `${MONTH_NAMES[mIdx] || m} ${Number(d)}`,
      hasYear: false,
      year: "",
      month: m,
      day: d,
    }
  }
  return { raw: null, display: null, hasYear: false, year: "", month: "", day: "" }
}

export function buildDisplayName(c: Partial<ContactDraft>): string {
  const fileAs = (c.file_as || "").trim()
  if (fileAs) return fileAs

  const personParts = [c.prefix, c.first_name, c.middle_name, c.last_name, c.suffix]
    .map((x) => (x || "").trim())
    .filter(Boolean)
  const personName = personParts.join(" ")
  const company = (c.company || "").trim()
  const nickname = (c.nickname || "").trim()

  if (c.contact_type === "business") {
    return company || personName || nickname || "Unnamed Business"
  }
  return personName || company || nickname || "Unnamed Contact"
}

export function hasPersonOrBusinessName(c: Partial<ContactDraft>): boolean {
  return Boolean(
    (c.first_name || "").trim() ||
      (c.last_name || "").trim() ||
      (c.middle_name || "").trim() ||
      (c.nickname || "").trim() ||
      (c.file_as || "").trim() ||
      (c.company || "").trim()
  )
}

export function buildSearchText(c: Partial<ContactDraft>, categoryNames: string[] = []): string {
  const parts: string[] = []
  const push = (v?: string | null) => {
    if (v && String(v).trim()) parts.push(String(v).trim())
  }

  push(buildDisplayName(c))
  push(c.contact_type)
  push(c.prefix)
  push(c.first_name)
  push(c.middle_name)
  push(c.last_name)
  push(c.suffix)
  push(c.phonetic_first)
  push(c.phonetic_middle)
  push(c.phonetic_last)
  push(c.nickname)
  push(c.file_as)
  push(c.company)
  push(c.job_title)
  push(c.department)
  push(c.birthday)
  const bday = formatBirthdayDisplay(c.birthday, c.other_dates, c.birthday_no_year)
  if (bday.raw) push(bday.raw)
  if (bday.display) push(bday.display)
  push(c.notes)

  for (const p of c.phones || []) {
    push(p.label)
    push(p.value)
    const digits = normalizeDigits(p.value)
    if (digits) push(digits)
  }
  for (const e of c.emails || []) {
    push(e.label)
    push(e.value)
  }
  for (const a of c.addresses || []) {
    push(a.label)
    push(a.street)
    push(a.street2)
    push(a.city)
    push(a.state)
    push(a.postalCode)
    push(a.country)
  }
  for (const w of c.websites || []) {
    push(w.label)
    push(w.value)
  }
  for (const d of getVisibleOtherDates(c.other_dates)) {
    push(d.label)
    push(d.value)
  }
  for (const r of c.relationships || []) {
    push(r.label)
    push(r.value)
  }
  for (const cf of c.custom_fields || []) {
    push(cf.label)
    push(cf.value)
  }
  for (const cn of categoryNames) push(cn)

  return parts.join(" ").toLowerCase()
}

export function formatAddressOneLine(a: ContactAddress): string {
  return [a.street, a.street2, [a.city, a.state, a.postalCode].filter(Boolean).join(" "), a.country]
    .map((x) => (x || "").trim())
    .filter(Boolean)
    .join(", ")
}

function dedupeLabeled(list: LabeledValue[], normalizeVal?: (v: string) => string): LabeledValue[] {
  const seen = new Set<string>()
  const out: LabeledValue[] = []
  for (const item of list) {
    const val = String(item?.value || "").trim()
    if (!val) continue
    const key = normalizeVal ? normalizeVal(val) : val.toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({ label: String(item.label || "Other").trim() || "Other", value: val })
  }
  return out
}

function dedupeAddresses(list: ContactAddress[]): ContactAddress[] {
  const seen = new Set<string>()
  const out: ContactAddress[] = []
  for (const a of list) {
    const sig = formatAddressOneLine(a).toLowerCase()
    if (!sig || seen.has(sig)) continue
    seen.add(sig)
    out.push({
      label: (a.label || "Home").trim() || "Home",
      street: (a.street || "").trim(),
      street2: (a.street2 || "").trim() || undefined,
      city: (a.city || "").trim(),
      state: (a.state || "").trim(),
      postalCode: (a.postalCode || "").trim(),
      country: (a.country || "").trim(),
    })
  }
  return out
}

/**
 * Merges two contacts non-destructively (keeps existing non-empty values, fills blanks from incoming,
 * unions phones/emails/addresses/websites/dates/relationships/custom_fields/categories, concatenates distinct notes).
 */
export function mergeContactDrafts(primary: ContactFull, secondary: ContactDraft | ContactFull): ContactDraft {
  const pick = (a?: string | null, b?: string | null) => {
    const sa = (a || "").trim()
    const sb = (b || "").trim()
    return sa || sb || null
  }

  const primaryNoYear = getBirthdayNoYearFromOtherDates(primary.other_dates)
  const secondaryNoYear =
    ("birthday_no_year" in secondary ? secondary.birthday_no_year : null) ||
    getBirthdayNoYearFromOtherDates(secondary.other_dates)

  const mergedBirthday = pick(primary.birthday, secondary.birthday)
  const mergedBirthdayNoYear = mergedBirthday ? null : pick(primaryNoYear, secondaryNoYear)

  const notesA = (primary.notes || "").trim()
  const notesB = (secondary.notes || "").trim()
  let mergedNotes: string | null = notesA || notesB || null
  if (notesA && notesB && !notesA.includes(notesB)) {
    mergedNotes = `${notesA}\n\n---\n${notesB}`
  }

  return {
    contact_type: primary.contact_type || secondary.contact_type || "personal",
    prefix: pick(primary.prefix, secondary.prefix),
    first_name: pick(primary.first_name, secondary.first_name),
    middle_name: pick(primary.middle_name, secondary.middle_name),
    last_name: pick(primary.last_name, secondary.last_name),
    suffix: pick(primary.suffix, secondary.suffix),
    phonetic_first: pick(primary.phonetic_first, secondary.phonetic_first),
    phonetic_middle: pick(primary.phonetic_middle, secondary.phonetic_middle),
    phonetic_last: pick(primary.phonetic_last, secondary.phonetic_last),
    nickname: pick(primary.nickname, secondary.nickname),
    file_as: pick(primary.file_as, secondary.file_as),
    company: pick(primary.company, secondary.company),
    job_title: pick(primary.job_title, secondary.job_title),
    department: pick(primary.department, secondary.department),
    photo_thumb: primary.photo_thumb || secondary.photo_thumb || null,
    phones: dedupeLabeled([...(primary.phones || []), ...(secondary.phones || [])], (v) => normalizeDigits(v) || v.toLowerCase()),
    emails: dedupeLabeled([...(primary.emails || []), ...(secondary.emails || [])], normalizeEmail),
    addresses: dedupeAddresses([...(primary.addresses || []), ...(secondary.addresses || [])]),
    websites: dedupeLabeled([...(primary.websites || []), ...(secondary.websites || [])]),
    birthday: mergedBirthday,
    birthday_no_year: mergedBirthdayNoYear,
    other_dates: dedupeLabeled([
      ...getVisibleOtherDates(primary.other_dates),
      ...getVisibleOtherDates(secondary.other_dates),
    ]),
    relationships: dedupeLabeled([...(primary.relationships || []), ...(secondary.relationships || [])]),
    custom_fields: dedupeLabeled(
      [...(primary.custom_fields || []), ...(secondary.custom_fields || [])],
      (v) => v.toLowerCase()
    ),
    notes: mergedNotes,
    category_ids: Array.from(new Set([...(primary.category_ids || []), ...(secondary.category_ids || [])])),
    is_favorite: Boolean(primary.is_favorite || secondary.is_favorite),
  }
}

/**
 * Compresses an uploaded image file to a ~5 KB (96x96) square JPEG data URL in the browser.
 * Zero storage egress; keeps 50-contact pages lightweight.
 */
export async function compressContactPhoto(file: File): Promise<{ dataUrl: string; bytes: number }> {
  const bitmap = await createImageBitmap(file)
  const size = 96
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas not supported")

  // Center-crop square
  const minSide = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - minSide) / 2
  const sy = (bitmap.height - minSide) / 2
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size)
  bitmap.close?.()

  let quality = 0.72
  let dataUrl = canvas.toDataURL("image/jpeg", quality)
  while (dataUrl.length > 5400 && quality > 0.36) {
    quality -= 0.08
    dataUrl = canvas.toDataURL("image/jpeg", quality)
  }
  return { dataUrl, bytes: dataUrl.length }
}
