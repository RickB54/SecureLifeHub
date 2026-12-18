// Pure TypeScript rule-based on-device Smart Paste parser for Home Info (zero network, zero AI).
// Also exports file/size validators, Wi-Fi QR payload builder, and per-section Help guides.

export type HomeInfoSection =
  | "appliances"
  | "wifi"
  | "breaker"
  | "paint"
  | "contacts"
  | "manuals"

export const MAX_HOME_INFO_BYTES = 20 * 1024 // 20 KB
export const MAX_HOME_INFO_NOTES_CHARS = 10_000
export const ALLOWED_TEXT_EXTENSIONS = [".txt", ".md", ".csv", ".json"] as const

export interface ParsedHomeInfoRecord {
  id: string
  section: HomeInfoSection
  fields: Record<string, string>
  sourceLines: Record<string, string>
  unplacedLines: string[]
  lowConfidenceFields: string[]
  /** Sensitive secret (e.g. Wi-Fi password). Stored via encrypted/masked path ONLY; never placed in notes or raw text. */
  secretPassword?: string
}

export interface HomeInfoParseResult {
  records: ParsedHomeInfoRecord[]
  error?: string
}

export function validateHomeInfoImportFile(fileName: string, byteSize: number): { ok: boolean; error?: string } {
  const lower = String(fileName || "").toLowerCase().trim()
  const allowed = ALLOWED_TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext))
  if (!allowed) {
    return { ok: false, error: "Only text files. For PDFs or photos, copy the text and paste it." }
  }
  if (byteSize > MAX_HOME_INFO_BYTES) {
    return { ok: false, error: `File is too large (${Math.ceil(byteSize / 1024)} KB). Maximum is 20 KB.` }
  }
  return { ok: true }
}

export function validateHomeInfoPasteSize(text: string): { ok: boolean; bytes: number; error?: string } {
  const bytes = new TextEncoder().encode(String(text || "")).length
  if (bytes > MAX_HOME_INFO_BYTES) {
    return { ok: false, bytes, error: `Paste is too large (${Math.ceil(bytes / 1024)} KB). Maximum is 20 KB.` }
  }
  return { ok: true, bytes }
}

function addMonthsOrYears(dateIso: string, amount: number, unit: "year" | "month"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso)
  if (!m) return ""
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (Number.isNaN(d.getTime())) return ""
  if (unit === "year") d.setFullYear(d.getFullYear() + amount)
  else d.setMonth(d.getMonth() + amount)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function normalizeDateToISO(raw?: string): string {
  if (!raw) return ""
  const s = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const us = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(s)
  if (us) {
    const mm = us[1].padStart(2, "0")
    const dd = us[2].padStart(2, "0")
    const yyyy = us[3].length === 2 ? `20${us[3]}` : us[3]
    return `${yyyy}-${mm}-${dd}`
  }
  const parsed = new Date(s)
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`
  }
  return ""
}

function splitBlocks(raw: string): string[] {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean)
}

function uid(prefix: string, idx: number): string {
  return `${prefix}-${Date.now()}-${idx}`
}

export function parseHomeInfoText(section: HomeInfoSection, raw: string): HomeInfoParseResult {
  const check = validateHomeInfoPasteSize(raw)
  if (!check.ok) return { records: [], error: check.error }
  const text = String(raw || "").replace(/\r\n/g, "\n").trim()
  if (!text) return { records: [], error: "Paste some text first, or add an item manually." }

  const records: ParsedHomeInfoRecord[] = []

  if (section === "appliances") {
    const blocks = splitBlocks(text)
    blocks.forEach((block, bi) => {
      const fields: Record<string, string> = {
        name: "",
        brand: "",
        model: "",
        serial: "",
        purchaseDate: "",
        store: "",
        price: "",
        warrantyEnd: "",
        room: "",
        notes: "",
      }
      const sourceLines: Record<string, string> = {}
      const unplacedLines: string[] = []
      const lowConfidenceFields: string[] = []
      let warrantyPeriod: { amount: number; unit: "year" | "month"; line: string } | null = null

      for (const lineRaw of block.split("\n")) {
        const line = lineRaw.trim()
        if (!line) continue
        const kv = /^([A-Za-z0-9 \/\.#\-]+?)\s*[:=]\s*(.+)$/.exec(line)
        if (kv) {
          const k = kv[1].toLowerCase().trim()
          const v = kv[2].trim()
          if (/^(brand|make|manufacturer)$/.test(k)) {
            fields.brand = v; sourceLines.brand = line; continue
          }
          if (/^(name|item|appliance|product)$/.test(k)) {
            fields.name = v; sourceLines.name = line; continue
          }
          if (/^(model|model no\.?|model number|m\/n)$/.test(k)) {
            fields.model = v; sourceLines.model = line; continue
          }
          if (/^(serial|serial no\.?|serial number|s\/n)$/.test(k)) {
            fields.serial = v; sourceLines.serial = line; continue
          }
          if (/^(purchase date|purchased|date purchased|bought|date)$/.test(k)) {
            fields.purchaseDate = normalizeDateToISO(v) || v; sourceLines.purchaseDate = line; continue
          }
          if (/^(store|retailer|vendor|bought at|seller)$/.test(k)) {
            fields.store = v; sourceLines.store = line; continue
          }
          if (/^(price|cost|total|amount)$/.test(k)) {
            fields.price = v.replace(/[^0-9.]/g, ""); sourceLines.price = line; continue
          }
          if (/^(warranty end|warranty expires|warranty until|warranty)$/.test(k)) {
            const per = /(\d+)\s*(year|yr|month|mo)s?/i.exec(v)
            if (per) {
              warrantyPeriod = {
                amount: Number(per[1]),
                unit: /year|yr/i.test(per[2]) ? "year" : "month",
                line,
              }
            } else {
              fields.warrantyEnd = normalizeDateToISO(v) || v
              sourceLines.warrantyEnd = line
            }
            continue
          }
          if (/^(room|location|area)$/.test(k)) {
            fields.room = v; sourceLines.room = line; continue
          }
          if (/^(notes?)$/.test(k)) {
            fields.notes = fields.notes ? `${fields.notes}\n${v}` : v
            sourceLines.notes = line
            continue
          }
        }
        // Inline warranty phrase like "2 year warranty" or "warranty 18 months"
        const inlineW = /(\d+)\s*[-\s]?(year|yr|month|mo)s?\s+warranty|warranty\s*[:\-]?\s*(\d+)\s*[-\s]?(year|yr|month|mo)s?/i.exec(line)
        if (inlineW) {
          const amt = Number(inlineW[1] || inlineW[3])
          const unit = /year|yr/i.test(inlineW[2] || inlineW[4]) ? "year" : "month"
          warrantyPeriod = { amount: amt, unit, line }
          continue
        }
        // First unmatched line may be appliance name
        if (!fields.name && line.length <= 60) {
          fields.name = line
          sourceLines.name = line
          lowConfidenceFields.push("name")
          continue
        }
        unplacedLines.push(line)
      }

      if (warrantyPeriod && fields.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(fields.purchaseDate) && !fields.warrantyEnd) {
        fields.warrantyEnd = addMonthsOrYears(fields.purchaseDate, warrantyPeriod.amount, warrantyPeriod.unit)
        sourceLines.warrantyEnd = warrantyPeriod.line
      } else if (warrantyPeriod && !fields.warrantyEnd) {
        unplacedLines.push(warrantyPeriod.line)
      }
      if (!fields.name && (fields.brand || fields.model)) {
        fields.name = [fields.brand, fields.model].filter(Boolean).join(" ")
      }
      if (unplacedLines.length > 0) {
        fields.notes = [fields.notes, ...unplacedLines].filter(Boolean).join("\n")
      }
      if (Object.values(fields).some(Boolean)) {
        records.push({ id: uid("app", bi), section, fields, sourceLines, unplacedLines, lowConfidenceFields })
      }
    })
  } else if (section === "wifi") {
    const blocks = splitBlocks(text)
    blocks.forEach((block, bi) => {
      const fields: Record<string, string> = { ssid: "", security: "WPA2", notes: "" }
      const sourceLines: Record<string, string> = {}
      const unplacedLines: string[] = []
      const lowConfidenceFields: string[] = []
      let secretPassword = ""

      for (const lineRaw of block.split("\n")) {
        const line = lineRaw.trim()
        if (!line) continue
        const kv = /^([A-Za-z0-9 \/\.#\-]+?)\s*[:=]\s*(.+)$/.exec(line)
        if (kv) {
          const k = kv[1].toLowerCase().trim()
          const v = kv[2].trim()
          if (/^(ssid|network|network name|wifi|wi-fi|name)$/.test(k)) {
            fields.ssid = v; sourceLines.ssid = line; continue
          }
          if (/^(password|passphrase|key|wifi password|pwd|pass)$/.test(k)) {
            // Never place raw password into notes or sourceLines
            secretPassword = v; continue
          }
          if (/^(security|encryption|type|auth)$/.test(k)) {
            fields.security = v; sourceLines.security = line; continue
          }
        }
        unplacedLines.push(line)
      }
      if (unplacedLines.length > 0) {
        fields.notes = unplacedLines.join("\n")
      }
      if (fields.ssid || secretPassword) {
        records.push({ id: uid("wifi", bi), section, fields, sourceLines, unplacedLines, lowConfidenceFields, secretPassword })
      }
    })
  } else if (section === "breaker") {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean)
    lines.forEach((line, li) => {
      if (/^number\s*,\s*amps/i.test(line)) return // skip CSV header
      const fields: Record<string, string> = { number: "", amps: "", description: "", room: "", notes: "" }
      const sourceLines: Record<string, string> = {}
      const unplacedLines: string[] = []
      const lowConfidenceFields: string[] = []

      // Format 1: "1 - 20A - Kitchen outlets"
      const dash = /^#?(\d+[A-Za-z]?)\s*[-–—]\s*(\d+)\s*A(?:mps?)?\s*[-–—]\s*(.+)$/i.exec(line)
      // Format 2: "Breaker 5, 15 amp, Bedroom"
      const named = /^breaker\s*#?(\d+[A-Za-z]?)\s*,\s*(\d+)\s*(?:A|amps?)\s*,\s*(.+)$/i.exec(line)
      // Format 3: CSV "1, 20, Kitchen outlets, Kitchen"
      const csv = /^(\d+[A-Za-z]?)\s*,\s*(\d+)\s*(?:A|amps?)?\s*,\s*([^,]+)(?:,\s*(.+))?$/i.exec(line)

      if (dash) {
        fields.number = dash[1]; fields.amps = dash[2]; fields.description = dash[3].trim()
        sourceLines.number = line; sourceLines.amps = line; sourceLines.description = line
      } else if (named) {
        fields.number = named[1]; fields.amps = named[2]; fields.description = named[3].trim()
        sourceLines.number = line; sourceLines.amps = line; sourceLines.description = line
      } else if (csv) {
        fields.number = csv[1]; fields.amps = csv[2]; fields.description = csv[3].trim(); fields.room = (csv[4] || "").trim()
        sourceLines.number = line; sourceLines.amps = line; sourceLines.description = line
      } else {
        unplacedLines.push(line)
        fields.description = line
        fields.notes = line
        lowConfidenceFields.push("description")
      }
      records.push({ id: uid("brk", li), section, fields, sourceLines, unplacedLines, lowConfidenceFields })
    })
  } else if (section === "paint") {
    const blocks = splitBlocks(text)
    blocks.forEach((block, bi) => {
      const fields: Record<string, string> = { room: "", brand: "", colorName: "", colorCode: "", finish: "", date: "", notes: "" }
      const sourceLines: Record<string, string> = {}
      const unplacedLines: string[] = []
      const lowConfidenceFields: string[] = []

      for (const lineRaw of block.split("\n")) {
        const line = lineRaw.trim()
        if (!line) continue
        const kv = /^([A-Za-z0-9 \/\.#\-]+?)\s*[:=]\s*(.+)$/.exec(line)
        if (kv) {
          const k = kv[1].toLowerCase().trim()
          const v = kv[2].trim()
          if (/^(room|area|location)$/.test(k)) { fields.room = v; sourceLines.room = line; continue }
          if (/^(brand|make|manufacturer)$/.test(k)) { fields.brand = v; sourceLines.brand = line; continue }
          if (/^(color|color name|name|shade)$/.test(k)) { fields.colorName = v; sourceLines.colorName = line; continue }
          if (/^(code|color code|hex|number|#)$/.test(k)) { fields.colorCode = v; sourceLines.colorCode = line; continue }
          if (/^(finish|sheen)$/.test(k)) { fields.finish = v; sourceLines.finish = line; continue }
          if (/^(date|painted|painted on)$/.test(k)) { fields.date = normalizeDateToISO(v) || v; sourceLines.date = line; continue }
        }
        const codeMatch = /(#[0-9A-Fa-f]{6}\b|\bSW\s?\d{3,4}\b|\bBM\s?[A-Z]{1,3}-?\d{1,4}\b)/.exec(line)
        if (codeMatch && !fields.colorCode) {
          fields.colorCode = codeMatch[1]
          sourceLines.colorCode = line
          continue
        }
        unplacedLines.push(line)
      }
      if (unplacedLines.length > 0) fields.notes = unplacedLines.join("\n")
      if (Object.values(fields).some(Boolean)) {
        records.push({ id: uid("pnt", bi), section, fields, sourceLines, unplacedLines, lowConfidenceFields })
      }
    })
  } else if (section === "contacts") {
    const blocks = splitBlocks(text)
    blocks.forEach((block, bi) => {
      const fields: Record<string, string> = { name: "", trade: "", phone: "", email: "", accountNumber: "", notes: "" }
      const sourceLines: Record<string, string> = {}
      const unplacedLines: string[] = []
      const lowConfidenceFields: string[] = []

      for (const lineRaw of block.split("\n")) {
        const line = lineRaw.trim()
        if (!line) continue
        const kv = /^([A-Za-z0-9 \/\.#\-]+?)\s*[:=]\s*(.+)$/.exec(line)
        if (kv) {
          const k = kv[1].toLowerCase().trim()
          const v = kv[2].trim()
          if (/^(name|company|vendor|contractor)$/.test(k)) { fields.name = v; sourceLines.name = line; continue }
          if (/^(trade|service|type|role|specialty)$/.test(k)) { fields.trade = v; sourceLines.trade = line; continue }
          if (/^(phone|tel|cell|mobile|call)$/.test(k)) { fields.phone = v; sourceLines.phone = line; continue }
          if (/^(email|e-mail|mail)$/.test(k)) { fields.email = v; sourceLines.email = line; continue }
          if (/^(account|account #|account number|acct|policy)$/.test(k)) { fields.accountNumber = v; sourceLines.accountNumber = line; continue }
        }
        const emailM = /([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})/.exec(line)
        const phoneM = /(\+?1?[\s.\-]?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4})/.exec(line)
        if (emailM && !fields.email) { fields.email = emailM[1]; sourceLines.email = line; continue }
        if (phoneM && !fields.phone) { fields.phone = phoneM[1]; sourceLines.phone = line; continue }
        if (!fields.name) { fields.name = line; sourceLines.name = line; lowConfidenceFields.push("name"); continue }
        unplacedLines.push(line)
      }
      if (unplacedLines.length > 0) fields.notes = unplacedLines.join("\n")
      if (Object.values(fields).some(Boolean)) {
        records.push({ id: uid("cnt", bi), section, fields, sourceLines, unplacedLines, lowConfidenceFields })
      }
    })
  } else if (section === "manuals") {
    const blocks = splitBlocks(text)
    blocks.forEach((block, bi) => {
      const fields: Record<string, string> = { title: "", type: "Manual", url: "", notes: "" }
      const sourceLines: Record<string, string> = {}
      const unplacedLines: string[] = []
      const lowConfidenceFields: string[] = []

      for (const lineRaw of block.split("\n")) {
        const line = lineRaw.trim()
        if (!line) continue
        const kv = /^([A-Za-z0-9 \/\.#\-]+?)\s*[:=]\s*(.+)$/.exec(line)
        if (kv) {
          const k = kv[1].toLowerCase().trim()
          const v = kv[2].trim()
          if (/^(title|name|manual|document)$/.test(k)) { fields.title = v; sourceLines.title = line; continue }
          if (/^(type|category|kind)$/.test(k)) { fields.type = v; sourceLines.type = line; continue }
          if (/^(url|link|website|web)$/.test(k)) { fields.url = v; sourceLines.url = line; continue }
        }
        const urlM = /(https?:\/\/\S+)/i.exec(line)
        if (urlM && !fields.url) { fields.url = urlM[1]; sourceLines.url = line; continue }
        if (!fields.title) { fields.title = line; sourceLines.title = line; lowConfidenceFields.push("title"); continue }
        unplacedLines.push(line)
      }
      if (unplacedLines.length > 0) fields.notes = unplacedLines.join("\n")
      if (Object.values(fields).some(Boolean)) {
        records.push({ id: uid("man", bi), section, fields, sourceLines, unplacedLines, lowConfidenceFields })
      }
    })
  }

  if (records.length === 0) {
    return { records: [], error: "Could not detect any fields from that text. Try the manual form instead." }
  }
  return { records }
}

/**
 * Builds an on-device Wi-Fi QR payload string (zero network calls).
 */
export function buildWifiQrPayload(ssid: string, password: string, security = "WPA"): string {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1")
  const sec = /nopass|none|open/i.test(security) ? "nopass" : /wep/i.test(security) ? "WEP" : "WPA"
  return `WIFI:T:${sec};S:${esc(ssid)};P:${esc(password)};;`
}

export const HOME_INFO_SECTION_HELP: Record<
  HomeInfoSection,
  { title: string; purpose: string; manual: string; example: string; secretRule: string; egressTip: string }
> = {
  appliances: {
    title: "Appliances",
    purpose: "Track brand, model, serial number, purchase info, and warranty dates for home appliances.",
    manual: "Tap + Add and fill in brand, model, serial, purchase date, and warranty end date.",
    example: "Fridge\nBrand: Samsung\nModel: RF28R7351SR\nSerial: 0B2345X\nPurchase Date: 2024-06-15\n2 year warranty",
    secretRule: "No secrets needed here; do not paste account passwords into appliance notes.",
    egressTip: "Keep notes short. Save the manufacturer's support URL in Manuals instead of pasting whole manuals.",
  },
  wifi: {
    title: "Wi-Fi",
    purpose: "Store network names (SSID), security type, and masked passwords with on-device QR payloads.",
    manual: "Tap + Add, enter SSID, security type, and password (masked by default).",
    example: "SSID: HomeNetwork\nPassword: MySamplePassword123\nSecurity: WPA2",
    secretRule: "Passwords are masked by default, reveal for 60 seconds after unlock, and raw pasted text is never stored.",
    egressTip: "Wi-Fi entries are tiny (< 1 KB) and QR strings are generated locally with zero network calls.",
  },
  breaker: {
    title: "Breaker Panel",
    purpose: "Map every circuit number, amp rating, description, and room in your electrical panel.",
    manual: "Tap + Add and enter breaker number, amps, description, and room.",
    example: "1 - 20A - Kitchen outlets\nBreaker 5, 15 amp, Bedroom",
    secretRule: "No sensitive secrets required.",
    egressTip: "One short line per breaker keeps your whole panel under 2 KB.",
  },
  paint: {
    title: "Paint & Finishes",
    purpose: "Save room paint colors, brands, color codes (hex, SW, BM), finishes, and color swatches.",
    manual: "Tap + Add, pick a swatch color, and enter room, brand, code, and finish.",
    example: "Room: Kitchen\nBrand: Sherwin-Williams\nColor: Alabaster\nCode: SW 7008\nFinish: Eggshell",
    secretRule: "Color swatch uses a pure color picker — no photo uploads.",
    egressTip: "Text + hex swatch saves megabytes compared to uploading paint can photos.",
  },
  contacts: {
    title: "Who to Call",
    purpose: "Keep trusted plumbers, electricians, HVAC techs, and account numbers handy.",
    manual: "Tap + Add for name, trade, phone, email, and account number.",
    example: "Acme Plumbing\nTrade: Plumber\n(555) 234-5678\nhello@acme.example",
    secretRule: "Avoid pasting PINs or portal passwords in notes.",
    egressTip: "Separate multiple pasted contacts with a blank line to import them all at once.",
  },
  manuals: {
    title: "Manuals & Links",
    purpose: "Save manufacturer manual links and short text notes (no PDF uploads).",
    manual: "Tap + Add, enter title, type, and the manufacturer's web link.",
    example: "Title: Kitchen Fan Lamp Manual\nType: Manual\nURL: https://example.com/manual",
    secretRule: "No secrets needed here.",
    egressTip: "Save the web link instead of pasting a whole manual to keep Supabase egress near zero.",
  },
}
