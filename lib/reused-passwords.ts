"use client"

export type ReuseWorkflowStatus = "not_started" | "ready" | "changed"

export interface PasswordHistoryEntry {
  password: string
  changedAt: string
  restoredFrom?: boolean
  batchId?: string
}

export interface BatchRestorePoint {
  originalPassword: string
  title: string
  website: string
  capturedAt: string
}

export interface ItemReuseWorkflow {
  status: ReuseWorkflowStatus
  pendingPassword?: string
  changedAt?: string
  batchId?: string
  batchCreatedAt?: string
  restorePoint?: BatchRestorePoint
  passwordHistory?: PasswordHistoryEntry[]
}

export interface PasswordRuleConfig {
  prefix: string
  suffix: string
  insertText: string
  insertAfter: number
  baseOverride?: string
}

export function formatLocalMMDDYYYY(date: Date = new Date()): string {
  const mm = String(date.getMonth() + 1).padStart(2, "0")
  const dd = String(date.getDate()).padStart(2, "0")
  const yyyy = date.getFullYear()
  return `${mm}-${dd}-${yyyy}`
}

export function formatLocalDateTime(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString(undefined, {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

export function normalizeSafeExternalUrl(raw?: string | null): string | null {
  const trimmed = String(raw || "").trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:")
  ) {
    return null
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withProto)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function extractSiteCode(website?: string | null, title?: string | null): string {
  const tryExtract = (input?: string | null): string => {
    const raw = String(input || "").trim()
    if (!raw) return ""
    let host = raw
    const safeUrl = normalizeSafeExternalUrl(raw)
    if (safeUrl) {
      try {
        host = new URL(safeUrl).hostname
      } catch {}
    }
    host = host.replace(/^www\./i, "")
    const clean = host.replace(/[^a-zA-Z0-9]/g, "")
    return clean.slice(0, 3).toLowerCase()
  }

  const fromSite = tryExtract(website)
  if (fromSite) return fromSite
  const fromTitle = String(title || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 3)
    .toLowerCase()
  return fromTitle || "sit"
}

function resolveRuleTokens(template: string, siteCode: string, itemNumber: number): string {
  return String(template || "")
    .replace(/\{site\}/gi, siteCode)
    .replace(/\{n\}/gi, String(itemNumber))
}

export function applyPasswordRule(
  basePassword: string,
  rule: PasswordRuleConfig,
  siteCode: string,
  itemNumber: number
): string {
  const base =
    typeof rule.baseOverride === "string" && rule.baseOverride.length > 0
      ? rule.baseOverride
      : basePassword
  const prefix = resolveRuleTokens(rule.prefix, siteCode, itemNumber)
  const insertText = resolveRuleTokens(rule.insertText, siteCode, itemNumber)
  const suffix = resolveRuleTokens(rule.suffix, siteCode, itemNumber)
  const pos = Math.max(0, Math.min(base.length, Math.floor(Number(rule.insertAfter) || 0)))
  const middle = insertText ? `${base.slice(0, pos)}${insertText}${base.slice(pos)}` : base
  return `${prefix}${middle}${suffix}`
}

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0
  const maxValid = Math.floor(0x100000000 / maxExclusive) * maxExclusive
  const buf = new Uint32Array(1)
  while (true) {
    crypto.getRandomValues(buf)
    if (buf[0] < maxValid) {
      return buf[0] % maxExclusive
    }
  }
}

export function generateUniqueRandomPassword(requestedLength = 20): string {
  const len = Math.max(16, Math.min(24, Math.floor(Number(requestedLength) || 20)))
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const lower = "abcdefghijkmnopqrstuvwxyz"
  const digits = "23456789"
  const symbols = "!@#$%^&*-_+="
  const all = upper + lower + digits + symbols

  const chars: string[] = [
    upper[secureRandomInt(upper.length)],
    lower[secureRandomInt(lower.length)],
    digits[secureRandomInt(digits.length)],
    symbols[secureRandomInt(symbols.length)],
  ]

  while (chars.length < len) {
    chars.push(all[secureRandomInt(all.length)])
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }

  return chars.join("")
}

export function appendNoteLine(existingNotes: string | null | undefined, line: string): string {
  const existing = typeof existingNotes === "string" ? existingNotes : ""
  if (!existing) return line
  return existing.endsWith("\n") ? `${existing}${line}` : `${existing}\n${line}`
}

export function appendPasswordChangeNote(
  existingNotes: string | null | undefined,
  oldPassword: string,
  newPassword: string,
  date: Date = new Date()
): string {
  const dateStr = formatLocalMMDDYYYY(date)
  return appendNoteLine(
    existingNotes,
    `Changed password on ${dateStr} from ${oldPassword} to ${newPassword}.`
  )
}

export function appendPasswordRestoreNote(
  existingNotes: string | null | undefined,
  removedPassword: string,
  restoredPassword: string,
  date: Date = new Date()
): string {
  const dateStr = formatLocalMMDDYYYY(date)
  return appendNoteLine(
    existingNotes,
    `Restored password on ${dateStr} from ${removedPassword} back to ${restoredPassword}.`
  )
}

export function readItemReuseWorkflow(itemMetadata: any): ItemReuseWorkflow {
  const raw = itemMetadata?.reuse_workflow
  if (!raw || typeof raw !== "object") {
    return { status: "not_started", passwordHistory: [] }
  }
  const status: ReuseWorkflowStatus =
    raw.status === "ready" || raw.status === "changed" ? raw.status : "not_started"
  const passwordHistory = Array.isArray(raw.passwordHistory)
    ? raw.passwordHistory.filter(
        (h: any) => h && typeof h.password === "string" && typeof h.changedAt === "string"
      )
    : []
  return {
    status,
    pendingPassword: typeof raw.pendingPassword === "string" ? raw.pendingPassword : undefined,
    changedAt: typeof raw.changedAt === "string" ? raw.changedAt : undefined,
    batchId: typeof raw.batchId === "string" ? raw.batchId : undefined,
    batchCreatedAt: typeof raw.batchCreatedAt === "string" ? raw.batchCreatedAt : undefined,
    restorePoint:
      raw.restorePoint && typeof raw.restorePoint.originalPassword === "string"
        ? {
            originalPassword: raw.restorePoint.originalPassword,
            title: String(raw.restorePoint.title || ""),
            website: String(raw.restorePoint.website || ""),
            capturedAt: String(raw.restorePoint.capturedAt || ""),
          }
        : undefined,
    passwordHistory,
  }
}

export function mergeReuseWorkflowMetadata(
  existingMetadata: any,
  nextWorkflow: ItemReuseWorkflow
): Record<string, any> {
  const base =
    existingMetadata && typeof existingMetadata === "object" && !Array.isArray(existingMetadata)
      ? { ...existingMetadata }
      : {}
  return {
    ...base,
    reuse_workflow: nextWorkflow,
  }
}
