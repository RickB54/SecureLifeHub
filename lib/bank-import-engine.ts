"use client"

import { getUserLocalItem, setUserLocalItem } from "@/lib/user-storage"

export const BANK_IMPORT_ENABLED_KEY = "slh_bank_import_enabled_v1"
const BANK_ACCOUNTS_KEY = "slh_bank_accounts_v1"
const BANK_CAT_RULES_KEY = "slh_bank_cat_rules_v1"
const BANK_SS_RULES_KEY = "slh_bank_ss_rules_v1"
const BANK_BATCHES_KEY = "slh_bank_import_batches_v1"

export interface BankAccountProfile {
  id: string
  nickname: string
  type: "Checking" | "Savings" | "Credit Card" | "Other"
  last4?: string // NEVER store full account numbers
}

export interface ParsedBankTx {
  tempId: string
  date: string // YYYY-MM-DD
  description: string
  amount: number // positive = inflow (income), negative = outflow (expense)
  bankTxId?: string
  suggestedCategory: string
  isDuplicate?: boolean
  duplicateReason?: string
}

export interface CsvColumnMapping {
  dateCol: number
  descCol: number
  amountCol: number // -1 if using debit/credit
  debitCol: number
  creditCol: number
}

export interface BankCategoryRule {
  pattern: string
  category: string
}

export interface BankSSRule {
  id: string
  pattern: string
  minAmount?: number
  maxAmount?: number
  autoAdd: boolean
  paused: boolean
  createdAt: string
}

export interface BankImportBatch {
  id: string
  importedAt: string
  fileName: string
  accountNickname: string
  count: number
  vaultItemIds: string[]
}

export function isBankImportEnabled(userId?: string | null): boolean {
  if (!userId) return false
  return getUserLocalItem(userId, BANK_IMPORT_ENABLED_KEY) === "true"
}

export function setBankImportEnabled(userId: string, enabled: boolean): void {
  setUserLocalItem(userId, BANK_IMPORT_ENABLED_KEY, enabled ? "true" : "false")
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("slh_bank_import_toggle_changed"))
  }
}

export function loadBankAccounts(userId?: string | null): BankAccountProfile[] {
  if (!userId) return []
  try {
    const raw = getUserLocalItem(userId, BANK_ACCOUNTS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveBankAccounts(userId: string, accounts: BankAccountProfile[]): void {
  // Safety: strip any accidental digits beyond last 4
  const safe = accounts.map((a) => ({
    ...a,
    last4: a.last4 ? a.last4.replace(/\D/g, "").slice(-4) : undefined,
  }))
  setUserLocalItem(userId, BANK_ACCOUNTS_KEY, JSON.stringify(safe))
}

export function loadCategoryRules(userId?: string | null): BankCategoryRule[] {
  if (!userId) return []
  try {
    const raw = getUserLocalItem(userId, BANK_CAT_RULES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveCategoryRule(userId: string, description: string, category: string): void {
  const stem = normalizeDescStem(description)
  if (!stem || !category) return
  const rules = loadCategoryRules(userId).filter((r) => r.pattern.toLowerCase() !== stem.toLowerCase())
  rules.unshift({ pattern: stem, category })
  setUserLocalItem(userId, BANK_CAT_RULES_KEY, JSON.stringify(rules.slice(0, 200)))
}

export function loadSSRules(userId?: string | null): BankSSRule[] {
  if (!userId) return []
  try {
    const raw = getUserLocalItem(userId, BANK_SS_RULES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveSSRules(userId: string, rules: BankSSRule[]): void {
  setUserLocalItem(userId, BANK_SS_RULES_KEY, JSON.stringify(rules))
}

export function loadImportBatches(userId?: string | null): BankImportBatch[] {
  if (!userId) return []
  try {
    const raw = getUserLocalItem(userId, BANK_BATCHES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveImportBatches(userId: string, batches: BankImportBatch[]): void {
  setUserLocalItem(userId, BANK_BATCHES_KEY, JSON.stringify(batches.slice(0, 50)))
}

export function normalizeDescStem(desc: string): string {
  return String(desc || "")
    .replace(/\d{4,}/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32)
}

export function normalizeBankDate(raw: string): string | null {
  const s = String(raw || "").trim()
  if (!s) return null
  // YYYY-MM-DD
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (iso) {
    const y = Number(iso[1])
    if (y >= 1900 && y <= 2100) {
      return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`
    }
  }
  // OFX YYYYMMDD...
  const ofx = /^(\d{4})(\d{2})(\d{2})/.exec(s)
  if (ofx) {
    const y = Number(ofx[1])
    if (y >= 1900 && y <= 2100) return `${ofx[1]}-${ofx[2]}-${ofx[3]}`
  }
  // MM/DD/YYYY or M/D/YY
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s)
  if (us) {
    let y = Number(us[3])
    if (y < 100) y += y >= 70 ? 1900 : 2000
    if (y >= 1900 && y <= 2100) {
      return `${String(y).padStart(4, "0")}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`
    }
  }
  return null
}

export function parseBankAmount(raw: string): number {
  const s = String(raw || "").trim()
  if (!s) return NaN
  const negParens = s.startsWith("(") && s.endsWith(")")
  const cleaned = s.replace(/[$,()\s]/g, "")
  const num = Number(cleaned)
  if (!Number.isFinite(num)) return NaN
  return negParens ? -Math.abs(num) : num
}

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false
  const clean = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")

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
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ",") {
      row.push(field.trim())
      field = ""
    } else if (ch === "\n") {
      row.push(field.trim())
      if (row.some((c) => c !== "")) rows.push(row)
      row = []
      field = ""
    } else {
      field += ch
    }
  }
  row.push(field.trim())
  if (row.some((c) => c !== "")) rows.push(row)
  return rows
}

export function detectCsvMapping(headers: string[]): CsvColumnMapping {
  const lower = headers.map((h) => h.toLowerCase())
  const findCol = (patterns: RegExp[]) => lower.findIndex((h) => patterns.some((p) => p.test(h)))
  const dateCol = Math.max(0, findCol([/date/, /posted/, /trans.*date/]))
  const descCol = Math.max(0, findCol([/desc/, /memo/, /payee/, /name/, /detail/, /merchant/]))
  const amountCol = findCol([/^amount$/, /trans.*amount/, /^amt$/])
  const debitCol = findCol([/debit/, /withdrawal/, /outflow/])
  const creditCol = findCol([/credit/, /deposit/, /inflow/])
  return {
    dateCol,
    descCol: descCol === dateCol ? Math.min(1, headers.length - 1) : descCol,
    amountCol: amountCol >= 0 ? amountCol : debitCol < 0 && creditCol < 0 ? Math.min(2, headers.length - 1) : -1,
    debitCol,
    creditCol,
  }
}

export function suggestCategoryForTx(description: string, amount: number, userRules: BankCategoryRule[]): string {
  const lower = description.toLowerCase()
  for (const r of userRules) {
    if (r.pattern && lower.includes(r.pattern.toLowerCase())) return r.category
  }
  if (amount > 0) {
    if (/payroll|salary|direct dep|employer/i.test(lower)) return "Salary"
    if (/dividend|interest/i.test(lower)) return "Investments"
    return "Other Income"
  }
  if (/grocery|market|supermarket|food|cafe|coffee|restaurant/i.test(lower)) return "Food"
  if (/electric|water|gas bill|internet|utility|phone|wireless/i.test(lower)) return "Utilities"
  if (/rent|mortgage|housing/i.test(lower)) return "Housing"
  if (/pharmacy|clinic|medical|health|doctor|dental/i.test(lower)) return "Health"
  if (/fuel|gas station|auto|parking|transit|insurance/i.test(lower)) return "Transportation"
  return "Other"
}

export function buildTransactionsFromCsv(
  rows: string[][],
  mapping: CsvColumnMapping,
  userRules: BankCategoryRule[]
): ParsedBankTx[] {
  const out: ParsedBankTx[] = []
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    const date = normalizeBankDate(r[mapping.dateCol] || "")
    const desc = (r[mapping.descCol] || "").trim()
    if (!date || !desc) continue

    let amount = NaN
    if (mapping.amountCol >= 0) {
      amount = parseBankAmount(r[mapping.amountCol] || "")
    } else {
      const deb = mapping.debitCol >= 0 ? parseBankAmount(r[mapping.debitCol] || "") : NaN
      const cred = mapping.creditCol >= 0 ? parseBankAmount(r[mapping.creditCol] || "") : NaN
      if (Number.isFinite(cred) && cred !== 0) amount = Math.abs(cred)
      else if (Number.isFinite(deb) && deb !== 0) amount = -Math.abs(deb)
    }
    if (!Number.isFinite(amount) || amount === 0) continue

    out.push({
      tempId: `csv-${i}-${date}-${amount.toFixed(2)}`,
      date,
      description: desc,
      amount,
      suggestedCategory: suggestCategoryForTx(desc, amount, userRules),
    })
  }
  return out
}

export function parseOfxOrQfx(
  text: string,
  userRules: BankCategoryRule[]
): { transactions: ParsedBankTx[]; detectedLast4?: string } {
  const acctMatch = /<ACCTID>([^<\r\n]+)/i.exec(text)
  const detectedLast4 = acctMatch ? acctMatch[1].replace(/\D/g, "").slice(-4) || undefined : undefined

  const blocks = text.split(/<STMTTRN>/i).slice(1)
  const out: ParsedBankTx[] = []
  blocks.forEach((blk, idx) => {
    const endIdx = blk.search(/<\/STMTTRN>/i)
    const body = endIdx >= 0 ? blk.slice(0, endIdx) : blk
    const tag = (name: string) => {
      const m = new RegExp(`<${name}>([^<\\r\\n]+)`, "i").exec(body)
      return m ? m[1].trim() : ""
    }
    const date = normalizeBankDate(tag("DTPOSTED"))
    const amount = parseBankAmount(tag("TRNAMT"))
    const fitid = tag("FITID")
    const name = tag("NAME")
    const memo = tag("MEMO")
    const desc = [name, memo && memo !== name ? memo : ""].filter(Boolean).join(" - ") || "Bank Transaction"
    if (!date || !Number.isFinite(amount) || amount === 0) return

    out.push({
      tempId: `ofx-${idx}-${fitid || date}`,
      date,
      description: desc,
      amount,
      bankTxId: fitid || undefined,
      suggestedCategory: suggestCategoryForTx(desc, amount, userRules),
    })
  })
  return { transactions: out, detectedLast4 }
}

export function txFingerprint(date: string, amount: number, description: string): string {
  return `${date}|${amount.toFixed(2)}|${description.trim().toLowerCase().replace(/\s+/g, " ")}`
}

export function flagDuplicates(txs: ParsedBankTx[], existingBudgetRecords: any[]): ParsedBankTx[] {
  const existingBankIds = new Set<string>()
  const existingPrints = new Set<string>()
  for (const r of existingBudgetRecords) {
    const m = r.item_metadata || {}
    if (m.bank_tx_id) existingBankIds.add(String(m.bank_tx_id))
    const signedAmt = m.entry_type === "expense" ? -Math.abs(Number(m.amount) || 0) : Math.abs(Number(m.amount) || 0)
    if (m.date && r.title) {
      existingPrints.add(txFingerprint(String(m.date), signedAmt, String(r.title)))
    }
  }

  const seenInFile = new Set<string>()
  return txs.map((tx) => {
    const fp = txFingerprint(tx.date, tx.amount, tx.description)
    if (tx.bankTxId && existingBankIds.has(tx.bankTxId)) {
      return { ...tx, isDuplicate: true, duplicateReason: "Matching bank transaction ID" }
    }
    if (existingPrints.has(fp)) {
      return { ...tx, isDuplicate: true, duplicateReason: "Already imported (date, amount, description)" }
    }
    if (seenInFile.has(fp)) {
      return { ...tx, isDuplicate: true, duplicateReason: "Duplicate row in file" }
    }
    seenInFile.add(fp)
    return { ...tx, isDuplicate: false }
  })
}

export function matchSSRule(tx: ParsedBankTx, rules: BankSSRule[]): BankSSRule | null {
  if (tx.amount <= 0) return null
  const lower = tx.description.toLowerCase()
  for (const r of rules) {
    if (r.paused || !r.pattern.trim()) continue
    if (!lower.includes(r.pattern.trim().toLowerCase())) continue
    if (r.minAmount !== undefined && tx.amount < r.minAmount) continue
    if (r.maxAmount !== undefined && tx.amount > r.maxAmount) continue
    return r
  }
  return null
}

/**
 * Scans positive deposits in an import for recurring regular income (2+ deposits with matching description stem).
 * Never hardcodes any bank description — learns purely from the user's file.
 */
export function detectRecurringDeposits(txs: ParsedBankTx[], existingRules: BankSSRule[]): ParsedBankTx[] {
  const byStem = new Map<string, ParsedBankTx[]>()
  for (const tx of txs) {
    if (tx.amount <= 0 || tx.isDuplicate) continue
    if (matchSSRule(tx, existingRules)) continue
    const stem = normalizeDescStem(tx.description).toLowerCase()
    if (!stem) continue
    const arr = byStem.get(stem) || []
    arr.push(tx)
    byStem.set(stem, arr)
  }
  const candidates: ParsedBankTx[] = []
  for (const [, list] of byStem) {
    if (list.length >= 2) {
      candidates.push(list[0])
    }
  }
  return candidates
}
