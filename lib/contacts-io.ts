import {
  buildDisplayName,
  formatBirthdayDisplay,
  getVisibleOtherDates,
  hasPersonOrBusinessName,
  parseBirthdayInput,
  type ContactAddress,
  type ContactCategory,
  type ContactDraft,
  type ContactFull,
  type LabeledValue,
} from "./contacts-types"

export type ImportFormat = "google_csv" | "outlook_csv" | "vcard" | "json"

export interface ParsedImportResult {
  format: ImportFormat
  contacts: ContactDraft[]
  errors: { row: number; reason: string }[]
  unknownColumns: string[]
  detectedHeaders: string[]
}

// --- RFC-4180 CSV PARSER (preserves leading zeros, + signs, accents, and multi-line quoted notes) ---
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "")
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ",") {
        row.push(field)
        field = ""
      } else if (ch === "\r") {
        if (clean[i + 1] === "\n") i++
        row.push(field)
        rows.push(row)
        row = []
        field = ""
      } else if (ch === "\n") {
        row.push(field)
        rows.push(row)
        row = []
        field = ""
      } else {
        field += ch
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""))
}

function csvEscape(val: string | null | undefined): string {
  const s = val == null ? "" : String(val)
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function emptyDraft(): ContactDraft {
  return {
    contact_type: "personal",
    prefix: null,
    first_name: null,
    middle_name: null,
    last_name: null,
    suffix: null,
    phonetic_first: null,
    phonetic_middle: null,
    phonetic_last: null,
    nickname: null,
    file_as: null,
    company: null,
    job_title: null,
    department: null,
    photo_thumb: null,
    phones: [],
    emails: [],
    addresses: [],
    websites: [],
    birthday: null,
    birthday_no_year: null,
    other_dates: [],
    relationships: [],
    custom_fields: [],
    notes: null,
    category_ids: [],
    category_names: [],
    is_favorite: false,
  }
}

// --- GOOGLE CSV PARSER (handles both classic and 2024+ Google Contacts headers) ---
function parseGoogleCsv(rows: string[][]): ParsedImportResult {
  const headers = rows[0].map((h) => h.trim())
  const lowerHeaders = headers.map((h) => h.toLowerCase())
  const consumed = new Set<number>()

  const findIdx = (...names: string[]) => {
    for (const n of names) {
      const idx = lowerHeaders.indexOf(n.toLowerCase())
      if (idx !== -1) {
        consumed.add(idx)
        return idx
      }
    }
    return -1
  }

  const idxPrefix = findIdx("name prefix")
  const idxFirst = findIdx("first name", "given name")
  const idxMiddle = findIdx("middle name", "additional name")
  const idxLast = findIdx("last name", "family name")
  const idxSuffix = findIdx("name suffix")
  const idxFullName = findIdx("name")
  const idxPhFirst = findIdx("phonetic first name", "given name yomi")
  const idxPhMid = findIdx("phonetic middle name", "additional name yomi")
  const idxPhLast = findIdx("phonetic last name", "family name yomi")
  const idxNick = findIdx("nickname")
  const idxFileAs = findIdx("file as")
  const idxCompany = findIdx("organization name", "organization 1 - name")
  const idxTitle = findIdx("organization title", "organization 1 - title")
  const idxDept = findIdx("organization department", "organization 1 - department")
  const idxBday = findIdx("birthday")
  const idxNotes = findIdx("notes")
  const idxLabels = findIdx("labels", "group membership")
  const idxPhoto = findIdx("photo")

  // Numbered groups: Phone, E-mail, Address, Website, Event, Relation, Custom Field
  const indexedPairs = (prefix: string) => {
    const out: { labelIdx: number; valueIdx: number }[] = []
    for (let n = 1; n <= 12; n++) {
      const vIdx = lowerHeaders.indexOf(`${prefix} ${n} - value`)
      const lIdx = lowerHeaders.indexOf(`${prefix} ${n} - label`) !== -1
        ? lowerHeaders.indexOf(`${prefix} ${n} - label`)
        : lowerHeaders.indexOf(`${prefix} ${n} - type`)
      if (vIdx !== -1) {
        consumed.add(vIdx)
        if (lIdx !== -1) consumed.add(lIdx)
        out.push({ labelIdx: lIdx, valueIdx: vIdx })
      }
    }
    return out
  }

  const phoneCols = indexedPairs("phone")
  const emailCols = indexedPairs("e-mail")
  const webCols = indexedPairs("website")
  const eventCols = indexedPairs("event")
  const relCols = indexedPairs("relation")
  const customCols = indexedPairs("custom field")

  const addrCols: {
    labelIdx: number
    streetIdx: number
    extIdx: number
    cityIdx: number
    regionIdx: number
    postalIdx: number
    countryIdx: number
    formattedIdx: number
  }[] = []
  for (let n = 1; n <= 6; n++) {
    const streetIdx = lowerHeaders.indexOf(`address ${n} - street`)
    const formattedIdx = lowerHeaders.indexOf(`address ${n} - formatted`)
    const cityIdx = lowerHeaders.indexOf(`address ${n} - city`)
    const regionIdx = lowerHeaders.indexOf(`address ${n} - region`)
    const postalIdx = lowerHeaders.indexOf(`address ${n} - postal code`)
    const countryIdx = lowerHeaders.indexOf(`address ${n} - country`)
    const extIdx = lowerHeaders.indexOf(`address ${n} - extended address`)
    const labelIdx =
      lowerHeaders.indexOf(`address ${n} - label`) !== -1
        ? lowerHeaders.indexOf(`address ${n} - label`)
        : lowerHeaders.indexOf(`address ${n} - type`)
    if ([streetIdx, formattedIdx, cityIdx, postalIdx].some((x) => x !== -1)) {
      ;[labelIdx, streetIdx, extIdx, cityIdx, regionIdx, postalIdx, countryIdx, formattedIdx].forEach((i) => {
        if (i !== -1) consumed.add(i)
      })
      addrCols.push({ labelIdx, streetIdx, extIdx, cityIdx, regionIdx, postalIdx, countryIdx, formattedIdx })
    }
  }

  const unknownIndices: number[] = []
  headers.forEach((h, i) => {
    if (!consumed.has(i) && h) unknownIndices.push(i)
  })

  const contacts: ContactDraft[] = []
  const errors: { row: number; reason: string }[] = []

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r]
    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : "")
    const getRaw = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : "")

    const draft = emptyDraft()
    draft.prefix = get(idxPrefix) || null
    draft.first_name = get(idxFirst) || null
    draft.middle_name = get(idxMiddle) || null
    draft.last_name = get(idxLast) || null
    draft.suffix = get(idxSuffix) || null
    if (!draft.first_name && !draft.last_name && get(idxFullName)) {
      const parts = get(idxFullName).split(/\s+/)
      draft.first_name = parts[0] || null
      draft.last_name = parts.length > 1 ? parts.slice(1).join(" ") : null
    }
    draft.phonetic_first = get(idxPhFirst) || null
    draft.phonetic_middle = get(idxPhMid) || null
    draft.phonetic_last = get(idxPhLast) || null
    draft.nickname = get(idxNick) || null
    draft.file_as = get(idxFileAs) || null
    draft.company = get(idxCompany) || null
    draft.job_title = get(idxTitle) || null
    draft.department = get(idxDept) || null
    draft.notes = getRaw(idxNotes).replace(/\r\n/g, "\n").trim() || null

    if (idxPhoto !== -1 && get(idxPhoto).startsWith("data:image/")) {
      draft.photo_thumb = get(idxPhoto)
    }

    const bdayParsed = parseBirthdayInput(get(idxBday))
    draft.birthday = bdayParsed.birthdayDate
    draft.birthday_no_year = bdayParsed.birthdayNoYear

    // Google Labels -> categories & "* starred" -> favorite
    const rawLabels = get(idxLabels)
    if (rawLabels) {
      const tokens = rawLabels
        .split(/\s*:::\s*|[,;]+/)
        .map((t) => t.trim())
        .filter(Boolean)
      const cats: string[] = []
      for (const tok of tokens) {
        const lower = tok.toLowerCase()
        if (lower === "* starred" || lower === "starred") {
          draft.is_favorite = true
        } else if (lower === "* mycontacts" || lower === "mycontacts") {
          continue
        } else {
          cats.push(tok.replace(/^\*\s*/, ""))
        }
      }
      draft.category_names = Array.from(new Set(cats))
    }

    for (const p of phoneCols) {
      const val = get(p.valueIdx)
      if (!val) continue
      for (const part of val.split(/\s*:::\s*/).map((s) => s.trim()).filter(Boolean)) {
        draft.phones.push({ label: get(p.labelIdx) || "Mobile", value: part })
      }
    }
    for (const e of emailCols) {
      const val = get(e.valueIdx)
      if (!val) continue
      for (const part of val.split(/\s*:::\s*/).map((s) => s.trim()).filter(Boolean)) {
        draft.emails.push({ label: get(e.labelIdx) || "Personal", value: part })
      }
    }
    for (const w of webCols) {
      const val = get(w.valueIdx)
      if (val) draft.websites.push({ label: get(w.labelIdx) || "Website", value: val })
    }
    for (const ev of eventCols) {
      const val = get(ev.valueIdx)
      if (val) draft.other_dates.push({ label: get(ev.labelIdx) || "Date", value: val })
    }
    for (const rel of relCols) {
      const val = get(rel.valueIdx)
      if (val) draft.relationships.push({ label: get(rel.labelIdx) || "Related", value: val })
    }
    for (const cf of customCols) {
      const val = get(cf.valueIdx)
      if (val) draft.custom_fields.push({ label: get(cf.labelIdx) || "Custom", value: val })
    }
    for (const a of addrCols) {
      const street = get(a.streetIdx)
      const ext = get(a.extIdx)
      const city = get(a.cityIdx)
      const state = get(a.regionIdx)
      const postalCode = get(a.postalIdx)
      const country = get(a.countryIdx)
      const formatted = get(a.formattedIdx)
      if (street || ext || city || state || postalCode || country || formatted) {
        draft.addresses.push({
          label: get(a.labelIdx) || "Home",
          street: street || formatted,
          street2: ext || undefined,
          city,
          state,
          postalCode,
          country,
        })
      }
    }

    // Preserve any unknown columns as custom fields (never silently drop!)
    for (const uIdx of unknownIndices) {
      const val = get(uIdx)
      if (val) {
        draft.custom_fields.push({ label: headers[uIdx], value: val })
      }
    }

    if (!draft.first_name && !draft.last_name && draft.company) {
      draft.contact_type = "business"
    }

    if (!hasPersonOrBusinessName(draft)) {
      errors.push({ row: r + 1, reason: "Missing person or business name" })
      continue
    }

    contacts.push(draft)
  }

  return {
    format: "google_csv",
    contacts,
    errors,
    unknownColumns: unknownIndices.map((i) => headers[i]),
    detectedHeaders: headers,
  }
}

// --- OUTLOOK CSV PARSER ---
function parseOutlookCsv(rows: string[][]): ParsedImportResult {
  const headers = rows[0].map((h) => h.trim())
  const lowerHeaders = headers.map((h) => h.toLowerCase())
  const consumed = new Set<number>()
  const findIdx = (...names: string[]) => {
    for (const n of names) {
      const idx = lowerHeaders.indexOf(n.toLowerCase())
      if (idx !== -1) {
        consumed.add(idx)
        return idx
      }
    }
    return -1
  }

  const idxTitle = findIdx("title")
  const idxFirst = findIdx("first name")
  const idxMiddle = findIdx("middle name")
  const idxLast = findIdx("last name")
  const idxSuffix = findIdx("suffix")
  const idxCompany = findIdx("company")
  const idxDept = findIdx("department")
  const idxJob = findIdx("job title")
  const idxNick = findIdx("nickname")
  const idxBday = findIdx("birthday")
  const idxAnniv = findIdx("anniversary")
  const idxNotes = findIdx("notes")
  const idxWeb = findIdx("web page")
  const idxCats = findIdx("categories")

  const phoneMap: [string, number][] = [
    ["Mobile", findIdx("mobile phone")],
    ["Home", findIdx("home phone")],
    ["Home 2", findIdx("home phone 2")],
    ["Work", findIdx("business phone")],
    ["Work 2", findIdx("business phone 2")],
    ["Company", findIdx("company main phone")],
    ["Primary", findIdx("primary phone")],
    ["Other", findIdx("other phone")],
    ["Work Fax", findIdx("business fax")],
    ["Home Fax", findIdx("home fax")],
  ]
  const emailMap: [string, number][] = [
    ["Primary", findIdx("e-mail address")],
    ["Work", findIdx("e-mail 2 address")],
    ["Other", findIdx("e-mail 3 address")],
  ]
  const addrGroups = [
    {
      label: "Work",
      street: findIdx("business street"),
      street2: findIdx("business street 2"),
      city: findIdx("business city"),
      state: findIdx("business state"),
      postal: findIdx("business postal code"),
      country: findIdx("business country/region", "business country"),
    },
    {
      label: "Home",
      street: findIdx("home street"),
      street2: findIdx("home street 2"),
      city: findIdx("home city"),
      state: findIdx("home state"),
      postal: findIdx("home postal code"),
      country: findIdx("home country/region", "home country"),
    },
    {
      label: "Other",
      street: findIdx("other street"),
      street2: findIdx("other street 2"),
      city: findIdx("other city"),
      state: findIdx("other state"),
      postal: findIdx("other postal code"),
      country: findIdx("other country/region", "other country"),
    },
  ]

  const unknownIndices: number[] = []
  headers.forEach((h, i) => {
    if (!consumed.has(i) && h) unknownIndices.push(i)
  })

  const contacts: ContactDraft[] = []
  const errors: { row: number; reason: string }[] = []

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r]
    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : "")
    const getRaw = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : "")

    const draft = emptyDraft()
    draft.prefix = get(idxTitle) || null
    draft.first_name = get(idxFirst) || null
    draft.middle_name = get(idxMiddle) || null
    draft.last_name = get(idxLast) || null
    draft.suffix = get(idxSuffix) || null
    draft.company = get(idxCompany) || null
    draft.department = get(idxDept) || null
    draft.job_title = get(idxJob) || null
    draft.nickname = get(idxNick) || null
    draft.notes = getRaw(idxNotes).replace(/\r\n/g, "\n").trim() || null

    const bday = parseBirthdayInput(get(idxBday))
    draft.birthday = bday.birthdayDate
    draft.birthday_no_year = bday.birthdayNoYear

    if (get(idxAnniv)) {
      draft.other_dates.push({ label: "Anniversary", value: get(idxAnniv) })
    }
    if (get(idxWeb)) {
      draft.websites.push({ label: "Website", value: get(idxWeb) })
    }
    if (get(idxCats)) {
      draft.category_names = Array.from(
        new Set(
          get(idxCats)
            .split(/[;,]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      )
    }

    for (const [label, idx] of phoneMap) {
      const val = get(idx)
      if (val) draft.phones.push({ label, value: val })
    }
    for (const [label, idx] of emailMap) {
      const val = get(idx)
      if (val) draft.emails.push({ label, value: val })
    }
    for (const ag of addrGroups) {
      const street = get(ag.street)
      const street2 = get(ag.street2)
      const city = get(ag.city)
      const state = get(ag.state)
      const postalCode = get(ag.postal)
      const country = get(ag.country)
      if (street || street2 || city || state || postalCode || country) {
        draft.addresses.push({
          label: ag.label,
          street,
          street2: street2 || undefined,
          city,
          state,
          postalCode,
          country,
        })
      }
    }

    for (const uIdx of unknownIndices) {
      const val = get(uIdx)
      if (val) draft.custom_fields.push({ label: headers[uIdx], value: val })
    }

    if (!draft.first_name && !draft.last_name && draft.company) {
      draft.contact_type = "business"
    }

    if (!hasPersonOrBusinessName(draft)) {
      errors.push({ row: r + 1, reason: "Missing person or business name" })
      continue
    }
    contacts.push(draft)
  }

  return {
    format: "outlook_csv",
    contacts,
    errors,
    unknownColumns: unknownIndices.map((i) => headers[i]),
    detectedHeaders: headers,
  }
}

// --- VCARD (.vcf) PARSER (2.1 / 3.0 / 4.0) ---
function decodeQuotedPrintable(input: string): string {
  const bytes: number[] = []
  for (let i = 0; i < input.length; i++) {
    if (input[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(input.slice(i + 1, i + 3))) {
      bytes.push(parseInt(input.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      const encoded = new TextEncoder().encode(input[i])
      encoded.forEach((b) => bytes.push(b))
    }
  }
  try {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes))
  } catch {
    return input
  }
}

function unescapeVCardValue(val: string): string {
  return val
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
}

function extractVCardTypeLabel(params: string[], fallback: string): string {
  for (const p of params) {
    const m = p.match(/^TYPE=(.+)$/i)
    if (m) {
      const cleaned = m[1]
        .split(",")
        .map((x) => x.trim().replace(/^"|"$/g, ""))
        .filter((x) => x && !["INTERNET", "VOICE", "PREF"].includes(x.toUpperCase()))
      if (cleaned.length > 0) {
        const first = cleaned[0]
        return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
      }
    } else if (!p.includes("=") && !["INTERNET", "VOICE", "PREF", "CHARSET", "ENCODING"].includes(p.toUpperCase())) {
      return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
    }
  }
  return fallback
}

export function parseVCard(text: string): ParsedImportResult {
  const unfolded = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/=\n/g, "") // quoted-printable soft line break
    .replace(/\n[ \t]/g, "") // RFC folded line continuation

  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1)
  const contacts: ContactDraft[] = []
  const errors: { row: number; reason: string }[] = []
  const unknownSet = new Set<string>()

  blocks.forEach((rawBlock, idx) => {
    const endIdx = rawBlock.search(/END:VCARD/i)
    const block = endIdx !== -1 ? rawBlock.slice(0, endIdx) : rawBlock
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean)
    const draft = emptyDraft()
    let fnVal = ""

    for (const line of lines) {
      const colonIdx = line.indexOf(":")
      if (colonIdx === -1) continue
      const left = line.slice(0, colonIdx)
      let rawVal = line.slice(colonIdx + 1)
      const leftParts = left.split(";")
      const rawKey = leftParts[0].replace(/^[^.]+\./, "").toUpperCase()
      const params = leftParts.slice(1)
      const isQp = params.some((p) => /QUOTED-PRINTABLE/i.test(p))
      if (isQp) rawVal = decodeQuotedPrintable(rawVal)

      switch (rawKey) {
        case "VERSION":
        case "PRODID":
        case "REV":
        case "UID":
          break
        case "FN":
          fnVal = unescapeVCardValue(rawVal).trim()
          break
        case "N": {
          const [last, first, middle, prefix, suffix] = rawVal.split(";").map((s) => unescapeVCardValue(s).trim())
          if (last) draft.last_name = last
          if (first) draft.first_name = first
          if (middle) draft.middle_name = middle
          if (prefix) draft.prefix = prefix
          if (suffix) draft.suffix = suffix
          break
        }
        case "NICKNAME":
          draft.nickname = unescapeVCardValue(rawVal).trim() || null
          break
        case "ORG": {
          const [comp, dept] = rawVal.split(";").map((s) => unescapeVCardValue(s).trim())
          if (comp) draft.company = comp
          if (dept) draft.department = dept
          break
        }
        case "TITLE":
          draft.job_title = unescapeVCardValue(rawVal).trim() || null
          break
        case "TEL": {
          const val = unescapeVCardValue(rawVal).trim()
          if (val) draft.phones.push({ label: extractVCardTypeLabel(params, "Mobile"), value: val })
          break
        }
        case "EMAIL": {
          const val = unescapeVCardValue(rawVal).trim()
          if (val) draft.emails.push({ label: extractVCardTypeLabel(params, "Personal"), value: val })
          break
        }
        case "ADR": {
          const parts = rawVal.split(";").map((s) => unescapeVCardValue(s).trim())
          const [, ext, street, city, state, postalCode, country] = parts
          if (street || ext || city || state || postalCode || country) {
            draft.addresses.push({
              label: extractVCardTypeLabel(params, "Home"),
              street: street || "",
              street2: ext || undefined,
              city: city || "",
              state: state || "",
              postalCode: postalCode || "",
              country: country || "",
            })
          }
          break
        }
        case "URL": {
          const val = unescapeVCardValue(rawVal).trim()
          if (val) draft.websites.push({ label: extractVCardTypeLabel(params, "Website"), value: val })
          break
        }
        case "BDAY": {
          const b = parseBirthdayInput(rawVal.trim())
          draft.birthday = b.birthdayDate
          draft.birthday_no_year = b.birthdayNoYear
          break
        }
        case "ANNIVERSARY":
          if (rawVal.trim()) draft.other_dates.push({ label: "Anniversary", value: rawVal.trim() })
          break
        case "RELATED":
          if (rawVal.trim()) {
            draft.relationships.push({
              label: extractVCardTypeLabel(params, "Related"),
              value: unescapeVCardValue(rawVal).trim(),
            })
          }
          break
        case "NOTE":
          draft.notes = unescapeVCardValue(rawVal).trim() || null
          break
        case "CATEGORIES": {
          const cats = rawVal
            .split(",")
            .map((c) => unescapeVCardValue(c).trim())
            .filter(Boolean)
          const kept: string[] = []
          for (const c of cats) {
            if (c.toLowerCase() === "starred" || c.toLowerCase() === "* starred") {
              draft.is_favorite = true
            } else {
              kept.push(c)
            }
          }
          draft.category_names = Array.from(new Set([...(draft.category_names || []), ...kept]))
          break
        }
        case "X-PHONETIC-FIRST-NAME":
          draft.phonetic_first = unescapeVCardValue(rawVal).trim() || null
          break
        case "X-PHONETIC-MIDDLE-NAME":
          draft.phonetic_middle = unescapeVCardValue(rawVal).trim() || null
          break
        case "X-PHONETIC-LAST-NAME":
          draft.phonetic_last = unescapeVCardValue(rawVal).trim() || null
          break
        case "X-STARRED":
          if (/^(true|1|yes)$/i.test(rawVal.trim())) draft.is_favorite = true
          break
        case "PHOTO": {
          const val = rawVal.trim()
          if (val.startsWith("data:image/")) {
            draft.photo_thumb = val
          } else if (params.some((p) => /BASE64|ENCODING=b/i.test(p)) && val.length < 12000) {
            const isPng = params.some((p) => /PNG/i.test(p))
            draft.photo_thumb = `data:image/${isPng ? "png" : "jpeg"};base64,${val}`
          }
          break
        }
        default: {
          const val = unescapeVCardValue(rawVal).trim()
          if (val && rawKey) {
            unknownSet.add(rawKey)
            draft.custom_fields.push({ label: rawKey, value: val })
          }
        }
      }
    }

    if (!draft.first_name && !draft.last_name && fnVal) {
      if (draft.company && fnVal.toLowerCase() === draft.company.toLowerCase()) {
        draft.contact_type = "business"
      } else {
        const parts = fnVal.split(/\s+/)
        draft.first_name = parts[0] || null
        draft.last_name = parts.length > 1 ? parts.slice(1).join(" ") : null
      }
    } else if (!draft.first_name && !draft.last_name && draft.company) {
      draft.contact_type = "business"
    }

    if (!hasPersonOrBusinessName(draft)) {
      errors.push({ row: idx + 1, reason: "Missing person or business name" })
      return
    }
    contacts.push(draft)
  })

  return {
    format: "vcard",
    contacts,
    errors,
    unknownColumns: Array.from(unknownSet),
    detectedHeaders: ["vCard (.vcf)"],
  }
}

// --- JSON PARSER (full round-trip with every field, category_names, birthday_no_year & photo_thumb) ---
export function parseContactsJson(text: string): ParsedImportResult {
  const parsed = JSON.parse(text)
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.contacts) ? parsed.contacts : null
  if (!list) {
    throw new Error("JSON must be an array of contacts or an object with a 'contacts' array.")
  }

  const contacts: ContactDraft[] = []
  const errors: { row: number; reason: string }[] = []
  const knownKeys = new Set([
    "id", "user_id", "contact_type", "display_name", "prefix", "first_name", "middle_name", "last_name", "suffix",
    "phonetic_first", "phonetic_middle", "phonetic_last", "nickname", "file_as", "company", "job_title", "department",
    "photo_thumb", "primary_phone", "primary_email", "phones", "emails", "addresses", "websites", "birthday",
    "birthday_no_year", "other_dates", "relationships", "custom_fields", "notes", "category_ids", "category_names",
    "is_favorite", "deleted_at", "import_batch_id", "search_text", "created_at", "updated_at",
  ])
  const unknownSet = new Set<string>()

  list.forEach((raw: any, idx: number) => {
    if (!raw || typeof raw !== "object") {
      errors.push({ row: idx + 1, reason: "Invalid contact object" })
      return
    }
    const draft = emptyDraft()
    draft.contact_type = raw.contact_type === "business" ? "business" : "personal"
    draft.prefix = raw.prefix ?? null
    draft.first_name = raw.first_name ?? null
    draft.middle_name = raw.middle_name ?? null
    draft.last_name = raw.last_name ?? null
    draft.suffix = raw.suffix ?? null
    draft.phonetic_first = raw.phonetic_first ?? null
    draft.phonetic_middle = raw.phonetic_middle ?? null
    draft.phonetic_last = raw.phonetic_last ?? null
    draft.nickname = raw.nickname ?? null
    draft.file_as = raw.file_as ?? null
    draft.company = raw.company ?? null
    draft.job_title = raw.job_title ?? null
    draft.department = raw.department ?? null
    draft.photo_thumb = typeof raw.photo_thumb === "string" && raw.photo_thumb.startsWith("data:image/") ? raw.photo_thumb : null
    draft.phones = Array.isArray(raw.phones) ? raw.phones : []
    draft.emails = Array.isArray(raw.emails) ? raw.emails : []
    draft.addresses = Array.isArray(raw.addresses) ? raw.addresses : []
    draft.websites = Array.isArray(raw.websites) ? raw.websites : []
    const bday = parseBirthdayInput(raw.birthday || raw.birthday_no_year)
    draft.birthday = bday.birthdayDate
    draft.birthday_no_year = raw.birthday_no_year ? parseBirthdayInput(raw.birthday_no_year).birthdayNoYear : bday.birthdayNoYear
    draft.other_dates = Array.isArray(raw.other_dates) ? raw.other_dates : []
    draft.relationships = Array.isArray(raw.relationships) ? raw.relationships : []
    draft.custom_fields = Array.isArray(raw.custom_fields) ? [...raw.custom_fields] : []
    draft.notes = raw.notes ?? null
    draft.category_ids = []
    draft.category_names = Array.isArray(raw.category_names)
      ? raw.category_names.map((x: any) => String(x || "").trim()).filter(Boolean)
      : []
    draft.is_favorite = Boolean(raw.is_favorite)

    for (const [k, v] of Object.entries(raw)) {
      if (!knownKeys.has(k) && v != null && String(v).trim() !== "") {
        unknownSet.add(k)
        draft.custom_fields.push({ label: k, value: typeof v === "string" ? v : JSON.stringify(v) })
      }
    }

    if (!hasPersonOrBusinessName(draft)) {
      errors.push({ row: idx + 1, reason: "Missing person or business name" })
      return
    }
    contacts.push(draft)
  })

  return {
    format: "json",
    contacts,
    errors,
    unknownColumns: Array.from(unknownSet),
    detectedHeaders: ["JSON"],
  }
}

export function detectAndParseImport(fileName: string, text: string): ParsedImportResult {
  const lower = (fileName || "").toLowerCase()
  const trimmed = text.replace(/^\uFEFF/, "").trim()

  if (lower.endsWith(".vcf") || lower.endsWith(".vcard") || /^BEGIN:VCARD/i.test(trimmed)) {
    return parseVCard(text)
  }
  if (lower.endsWith(".json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseContactsJson(text)
  }

  const rows = parseCsv(text)
  if (rows.length < 2) {
    return { format: "google_csv", contacts: [], errors: [{ row: 1, reason: "CSV has no data rows" }], unknownColumns: [], detectedHeaders: rows[0] || [] }
  }
  const h = rows[0].map((x) => x.trim().toLowerCase())
  const isOutlook =
    h.includes("business street") ||
    h.includes("e-mail address") ||
    h.includes("mobile phone") ||
    h.includes("home street")
  return isOutlook ? parseOutlookCsv(rows) : parseGoogleCsv(rows)
}

// --- EXPORTERS ---
export function exportContactsToGoogleCsv(contacts: ContactFull[], categories: ContactCategory[]): string {
  const catById = new Map(categories.map((c) => [c.id, c.name]))
  const headers = [
    "Name Prefix", "First Name", "Middle Name", "Last Name", "Name Suffix",
    "Phonetic First Name", "Phonetic Middle Name", "Phonetic Last Name",
    "Nickname", "File As", "Organization Name", "Organization Title", "Organization Department",
    "Birthday", "Notes", "Labels",
    "Phone 1 - Label", "Phone 1 - Value", "Phone 2 - Label", "Phone 2 - Value", "Phone 3 - Label", "Phone 3 - Value",
    "E-mail 1 - Label", "E-mail 1 - Value", "E-mail 2 - Label", "E-mail 2 - Value",
    "Address 1 - Label", "Address 1 - Street", "Address 1 - Extended Address", "Address 1 - City", "Address 1 - Region", "Address 1 - Postal Code", "Address 1 - Country",
    "Website 1 - Label", "Website 1 - Value",
    "Event 1 - Label", "Event 1 - Value",
    "Relation 1 - Label", "Relation 1 - Value",
    "Custom Field 1 - Label", "Custom Field 1 - Value", "Custom Field 2 - Label", "Custom Field 2 - Value",
  ]

  const lines = [headers.map(csvEscape).join(",")]
  for (const c of contacts) {
    const bday = formatBirthdayDisplay(c.birthday, c.other_dates)
    const labelTokens: string[] = []
    if (c.is_favorite) labelTokens.push("* starred")
    for (const cid of c.category_ids || []) {
      const nm = catById.get(cid)
      if (nm) labelTokens.push(nm)
    }
    const phones = c.phones || []
    const emails = c.emails || []
    const addr = (c.addresses || [])[0]
    const web = (c.websites || [])[0]
    const ev = getVisibleOtherDates(c.other_dates)[0]
    const rel = (c.relationships || [])[0]
    const cfs = c.custom_fields || []

    const row = [
      c.prefix, c.first_name, c.middle_name, c.last_name, c.suffix,
      c.phonetic_first, c.phonetic_middle, c.phonetic_last,
      c.nickname, c.file_as, c.company, c.job_title, c.department,
      bday.raw || "", c.notes || "", labelTokens.join(" ::: "),
      phones[0]?.label || "", phones[0]?.value || "",
      phones[1]?.label || "", phones[1]?.value || "",
      phones[2]?.label || "", phones[2]?.value || "",
      emails[0]?.label || "", emails[0]?.value || "",
      emails[1]?.label || "", emails[1]?.value || "",
      addr?.label || "", addr?.street || "", addr?.street2 || "", addr?.city || "", addr?.state || "", addr?.postalCode || "", addr?.country || "",
      web?.label || "", web?.value || "",
      ev?.label || "", ev?.value || "",
      rel?.label || "", rel?.value || "",
      cfs[0]?.label || "", cfs[0]?.value || "",
      cfs[1]?.label || "", cfs[1]?.value || "",
    ]
    lines.push(row.map(csvEscape).join(","))
  }
  return "\uFEFF" + lines.join("\r\n")
}

function vcardEscape(val?: string | null): string {
  return String(val || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
}

export function exportContactsToVCard(contacts: ContactFull[], categories: ContactCategory[]): string {
  const catById = new Map(categories.map((c) => [c.id, c.name]))
  const cards: string[] = []

  for (const c of contacts) {
    const lines: string[] = ["BEGIN:VCARD", "VERSION:3.0"]
    lines.push(`FN:${vcardEscape(buildDisplayName(c))}`)
    lines.push(
      `N:${vcardEscape(c.last_name)};${vcardEscape(c.first_name)};${vcardEscape(c.middle_name)};${vcardEscape(c.prefix)};${vcardEscape(c.suffix)}`
    )
    if (c.nickname) lines.push(`NICKNAME:${vcardEscape(c.nickname)}`)
    if (c.phonetic_first) lines.push(`X-PHONETIC-FIRST-NAME:${vcardEscape(c.phonetic_first)}`)
    if (c.phonetic_middle) lines.push(`X-PHONETIC-MIDDLE-NAME:${vcardEscape(c.phonetic_middle)}`)
    if (c.phonetic_last) lines.push(`X-PHONETIC-LAST-NAME:${vcardEscape(c.phonetic_last)}`)
    if (c.company || c.department) {
      lines.push(`ORG:${vcardEscape(c.company)}${c.department ? `;${vcardEscape(c.department)}` : ""}`)
    }
    if (c.job_title) lines.push(`TITLE:${vcardEscape(c.job_title)}`)
    for (const p of c.phones || []) {
      lines.push(`TEL;TYPE=${(p.label || "CELL").toUpperCase()}:${p.value}`)
    }
    for (const e of c.emails || []) {
      lines.push(`EMAIL;TYPE=${(e.label || "INTERNET").toUpperCase()}:${e.value}`)
    }
    for (const a of c.addresses || []) {
      lines.push(
        `ADR;TYPE=${(a.label || "HOME").toUpperCase()}:;${vcardEscape(a.street2)};${vcardEscape(a.street)};${vcardEscape(a.city)};${vcardEscape(a.state)};${vcardEscape(a.postalCode)};${vcardEscape(a.country)}`
      )
    }
    for (const w of c.websites || []) {
      lines.push(`URL;TYPE=${(w.label || "HOME").toUpperCase()}:${w.value}`)
    }
    const bday = formatBirthdayDisplay(c.birthday, c.other_dates)
    if (bday.raw) {
      lines.push(bday.hasYear ? `BDAY:${bday.raw}` : `BDAY;VALUE=date:${bday.raw}`)
    }
    for (const d of getVisibleOtherDates(c.other_dates)) {
      lines.push(`X-SLH-DATE;TYPE=${vcardEscape(d.label)}:${vcardEscape(d.value)}`)
    }
    for (const r of c.relationships || []) {
      lines.push(`RELATED;TYPE=${vcardEscape(r.label)}:${vcardEscape(r.value)}`)
    }
    for (const cf of c.custom_fields || []) {
      const safeKey = `X-SLH-${cf.label.replace(/[^A-Za-z0-9-]/g, "_").toUpperCase()}`
      lines.push(`${safeKey}:${vcardEscape(cf.value)}`)
    }
    const cats = (c.category_ids || []).map((id) => catById.get(id)).filter(Boolean) as string[]
    if (cats.length > 0) lines.push(`CATEGORIES:${cats.map(vcardEscape).join(",")}`)
    if (c.is_favorite) lines.push("X-STARRED:TRUE")
    if (c.photo_thumb && c.photo_thumb.startsWith("data:image/")) {
      const b64 = c.photo_thumb.split(",")[1]
      if (b64) lines.push(`PHOTO;ENCODING=b;TYPE=JPEG:${b64}`)
    }
    if (c.notes) lines.push(`NOTE:${vcardEscape(c.notes)}`)
    lines.push("END:VCARD")
    cards.push(lines.join("\r\n"))
  }

  return cards.join("\r\n")
}

export function exportContactsToJson(contacts: ContactFull[], categories: ContactCategory[]): string {
  const catById = new Map(categories.map((c) => [c.id, c.name]))
  const payload = {
    format: "slh-contacts-v1",
    exported_at: new Date().toISOString(),
    categories: categories.map((c) => ({ name: c.name, color: c.color || null })),
    contacts: contacts.map((c) => {
      const bday = formatBirthdayDisplay(c.birthday, c.other_dates)
      return {
        contact_type: c.contact_type,
        display_name: c.display_name,
        prefix: c.prefix || null,
        first_name: c.first_name || null,
        middle_name: c.middle_name || null,
        last_name: c.last_name || null,
        suffix: c.suffix || null,
        phonetic_first: c.phonetic_first || null,
        phonetic_middle: c.phonetic_middle || null,
        phonetic_last: c.phonetic_last || null,
        nickname: c.nickname || null,
        file_as: c.file_as || null,
        company: c.company || null,
        job_title: c.job_title || null,
        department: c.department || null,
        photo_thumb: c.photo_thumb || null,
        phones: c.phones || [],
        emails: c.emails || [],
        addresses: c.addresses || [],
        websites: c.websites || [],
        birthday: c.birthday || null,
        birthday_no_year: !c.birthday && bday.raw ? bday.raw : null,
        other_dates: getVisibleOtherDates(c.other_dates),
        relationships: c.relationships || [],
        custom_fields: c.custom_fields || [],
        notes: c.notes || null,
        category_names: (c.category_ids || []).map((id) => catById.get(id)).filter(Boolean),
        is_favorite: Boolean(c.is_favorite),
      }
    }),
  }
  return JSON.stringify(payload, null, 2)
}
