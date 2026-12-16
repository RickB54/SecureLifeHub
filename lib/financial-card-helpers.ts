// Pure helpers for Financial Cards reveal/masking/formatting (no React/Supabase imports, unit-testable).

export interface NormalizedFinancialCardDetails {
  loaded: boolean
  unreadable: boolean
  cardNumber: string
  cardHolder: string
  expiry: string
  cvv: string
  bank: string
  network: string
  cardType: string
}

function isUnreadableCiphertext(val: unknown): boolean {
  if (typeof val !== "string") return false
  const s = val.trim()
  if (!s) return false
  if (s.startsWith("enc:") || s.startsWith("U2FsdGVkX1")) return true
  if (s.startsWith("{") && s.includes('"iv"') && s.includes('"ciphertext"')) return true
  return false
}

function pickFirstString(obj: Record<string, any>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === "string" && v.trim() !== "") return v.trim()
    if (typeof v === "number" && !Number.isNaN(v)) return String(v)
  }
  return ""
}

export function inferNetworkFromTitleOrNumber(title?: string, cardNumber?: string, explicitNetwork?: string): string {
  if (explicitNetwork && explicitNetwork.trim()) return explicitNetwork.trim()
  const t = String(title || "").toLowerCase()
  if (t.includes("visa")) return "Visa"
  if (t.includes("mastercard") || t.includes("master card")) return "Mastercard"
  if (t.includes("amex") || t.includes("american express")) return "American Express"
  if (t.includes("discover")) return "Discover"
  const digits = String(cardNumber || "").replace(/\D/g, "")
  if (digits.startsWith("4")) return "Visa"
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard"
  if (/^3[47]/.test(digits)) return "American Express"
  if (/^6(?:011|5)/.test(digits)) return "Discover"
  return ""
}

export function extractFinancialCardDetails(record: any): NormalizedFinancialCardDetails {
  const rawMeta = record?.item_metadata
  const loaded = Boolean(record?._detailsLoaded) || (rawMeta !== undefined && rawMeta !== null)

  if (typeof rawMeta === "string") {
    if (isUnreadableCiphertext(rawMeta)) {
      return {
        loaded: true,
        unreadable: true,
        cardNumber: "",
        cardHolder: "",
        expiry: "",
        cvv: "",
        bank: "",
        network: "",
        cardType: "credit",
      }
    }
    try {
      const parsed = JSON.parse(rawMeta)
      if (parsed && typeof parsed === "object") {
        return extractFinancialCardDetails({ ...record, item_metadata: parsed, _detailsLoaded: true })
      }
    } catch {
      return {
        loaded: true,
        unreadable: true,
        cardNumber: "",
        cardHolder: "",
        expiry: "",
        cvv: "",
        bank: "",
        network: "",
        cardType: "credit",
      }
    }
  }

  const meta: Record<string, any> = rawMeta && typeof rawMeta === "object" ? rawMeta : {}

  const cardNumber = pickFirstString(meta, ["cardNumber", "card_number", "number", "pan"])
  const cardHolder = pickFirstString(meta, ["name", "cardHolder", "cardholder", "card_holder", "holder", "holderName"])
  const expiry = pickFirstString(meta, ["expiry", "expiration", "expDate", "exp_date", "expires", "expiryDate"])
  const cvv = pickFirstString(meta, ["cvv", "cvc", "securityCode", "security_code", "pin_cvv"])
  const bank = pickFirstString(meta, ["bank", "bankName", "bank_name", "issuer"])
  const cardType = pickFirstString(meta, ["cardType", "card_type"]) || "credit"
  const explicitNetwork = pickFirstString(meta, ["network", "cardNetwork", "card_network", "brand"])
  const network = inferNetworkFromTitleOrNumber(record?.title, cardNumber, explicitNetwork)

  const unreadable =
    isUnreadableCiphertext(cardNumber) ||
    isUnreadableCiphertext(cvv) ||
    isUnreadableCiphertext(cardHolder) ||
    isUnreadableCiphertext(expiry)

  return {
    loaded,
    unreadable,
    cardNumber: unreadable ? "" : cardNumber,
    cardHolder: unreadable ? "" : cardHolder,
    expiry: unreadable ? "" : expiry,
    cvv: unreadable ? "" : cvv,
    bank,
    network,
    cardType,
  }
}

export function groupCardNumberIn4s(rawNumber: string): string {
  const digits = String(rawNumber || "").replace(/\s+/g, "")
  if (!digits) return ""
  return digits.replace(/(.{4})(?=.)/g, "$1 ").trim()
}

export function formatCardNumberDisplay(
  rawNumber: string,
  revealed: boolean,
  loaded: boolean
): { text: string; isMissing: boolean } {
  const clean = String(rawNumber || "").trim()
  if (revealed) {
    if (!loaded) return { text: "Loading...", isMissing: false }
    if (!clean) return { text: "Not saved", isMissing: true }
    return { text: groupCardNumberIn4s(clean), isMissing: false }
  }
  if (!clean) return { text: "•••• •••• •••• ••••", isMissing: false }
  const digits = clean.replace(/\s+/g, "")
  const last4 = digits.slice(-4)
  return { text: `•••• •••• •••• ${last4}`, isMissing: false }
}

export function formatCardFieldDisplay(
  value: string,
  revealed: boolean,
  loaded: boolean,
  maskedFallback: string = "••••"
): { text: string; isMissing: boolean } {
  const clean = String(value || "").trim()
  if (revealed) {
    if (!loaded) return { text: "Loading...", isMissing: false }
    if (!clean) return { text: "Not saved", isMissing: true }
    return { text: clean, isMissing: false }
  }
  return { text: clean || maskedFallback, isMissing: false }
}
