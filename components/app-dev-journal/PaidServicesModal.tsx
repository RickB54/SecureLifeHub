"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  CreditCard,
  Plus,
  X,
  Edit2,
  Trash2,
  Copy,
  Download,
  Upload,
  Printer,
  Search,
  ExternalLink,
  Check,
  Calendar,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  History,
  Bell,
} from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import DateField from "./journal/components/DateField"
import { formatDate, toIsoDate } from "./journal/dates"
import {
  defaultAccounts,
  defaultAiAgents,
  defaultAiTools,
  defaultCloudServices,
  defaultPlatforms,
} from "./journal/types"

export const PAID_SERVICES_STORAGE_KEY = "journal-paid-services"
export const PAID_SERVICES_EVENT = "slh_paid_services_changed"
const RETRO_RICK_MIGRATED_KEY = "slh_retro_rick_migrated_v1"

export const DEFAULT_PAID_SERVICE_TYPES = [
  "AI Agent",
  "Platform",
  "Cloud/Hosting",
  "Database",
  "Domain",
  "AI Tool",
  "Storage",
  "Software/Other",
] as const

export const AI_FILTER_TYPES = ["AI Agent", "Platform", "AI Tool"]

export type PaidBillingCycle = "Monthly" | "Quarterly" | "Yearly" | "One-time" | "Custom"
export type PaidServiceStatus = "Active" | "Free trial" | "Paused" | "Cancelled"
export type CancelByMode = "none" | "1d" | "3d" | "7d" | "pick"

export interface PaidPriceHistoryEntry {
  cost: number
  currency: string
  date: string
}

export interface PaidLinkedProject {
  id: string
  name: string
}

export interface PaidServiceItem {
  id: string
  name: string
  type: string
  accounts: string[]
  linkedProjects?: PaidLinkedProject[]
  plan: string
  cost: number
  currency: string
  billingCycle: PaidBillingCycle
  customCycleDays?: number
  status: PaidServiceStatus
  dateInitiated: string // YYYY-MM-DD (local)
  renewalDate: string // YYYY-MM-DD (local)
  autoRenew: boolean
  trialEndDate?: string // YYYY-MM-DD (local)
  cancelByMode?: CancelByMode
  cancelByDate?: string // YYYY-MM-DD (local)
  cancelNoticeDays?: number
  paymentMethod?: string
  billingEmail?: string
  url: string
  usageLimit?: string
  notes: string
  remindDaysBefore: number
  priceHistory?: PaidPriceHistoryEntry[]
  renewalHistory?: string[]
  updatedAt: string
}

export const PAID_BILLING_CYCLES: PaidBillingCycle[] = [
  "Monthly",
  "Quarterly",
  "Yearly",
  "One-time",
  "Custom",
]

export const PAID_SERVICE_STATUSES: PaidServiceStatus[] = [
  "Active",
  "Free trial",
  "Paused",
  "Cancelled",
]

export const CURRENCY_OPTIONS = ["USD", "EUR", "GBP", "CAD", "AUD"]

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "C$",
  AUD: "A$",
}

const CANCEL_BY_MODES: Array<{ id: CancelByMode; label: string; offsetDays?: number; tip: string }> = [
  { id: "none", label: "None", tip: "No cancel-by date set (optional)" },
  { id: "1d", label: "1 day before", offsetDays: 1, tip: "Auto-sets cancel-by date to 1 day before Next renewal date" },
  { id: "3d", label: "3 days before", offsetDays: 3, tip: "Auto-sets cancel-by date to 3 days before Next renewal date" },
  { id: "7d", label: "1 week before", offsetDays: 7, tip: "Auto-sets cancel-by date to 7 days before Next renewal date" },
  { id: "pick", label: "Pick date", tip: "Choose a specific fixed cancel-by date" },
]

// ============================================================================
// LOCAL DATE HELPERS (NEVER USE toISOString() FOR CALENDAR DATES)
// ============================================================================
function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

function formatLocalIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function getLocalTodayIso(): string {
  return formatLocalIso(new Date())
}

function parseLocalIso(val?: string): Date | null {
  const clean = toIsoDate(val || "")
  if (!clean) return null
  const [y, m, d] = clean.split("-").map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d)
}

function addMonthsClamped(iso: string, monthsToAdd: number): string {
  const base = parseLocalIso(iso)
  if (!base) return ""
  const origDay = base.getDate()
  const totalMonths = base.getFullYear() * 12 + base.getMonth() + monthsToAdd
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const lastDayOfMonth = new Date(targetYear, targetMonth + 1, 0).getDate()
  const clampedDay = Math.min(origDay, lastDayOfMonth)
  return formatLocalIso(new Date(targetYear, targetMonth, clampedDay))
}

function addDaysLocal(iso: string, deltaDays: number): string {
  const base = parseLocalIso(iso)
  if (!base) return ""
  return formatLocalIso(new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays))
}

function daysBetweenLocalToday(isoDate?: string): number | null {
  const target = parseLocalIso(isoDate)
  if (!target) return null
  const now = new Date()
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - todayLocal.getTime()) / 86400000)
}

/** Auto-fill Next renewal date from Date initiated + Billing cycle (rolling forward to >= today) */
function computeAutoRenewalDate(initiatedIso: string, cycle: PaidBillingCycle): string {
  const cleanInit = toIsoDate(initiatedIso)
  if (!cleanInit) return ""
  const stepMonths =
    cycle === "Monthly" ? 1 : cycle === "Quarterly" ? 3 : cycle === "Yearly" ? 12 : 0
  if (stepMonths === 0) return "" // One-time and Custom stay blank

  const todayIso = getLocalTodayIso()
  let mult = 1
  let candidate = addMonthsClamped(cleanInit, stepMonths * mult)
  while (candidate && candidate < todayIso && mult < 1200) {
    mult += 1
    candidate = addMonthsClamped(cleanInit, stepMonths * mult)
  }
  return candidate
}

function advanceDateByCycle(isoDate: string, cycle: PaidBillingCycle, customDays?: number): string {
  const clean = toIsoDate(isoDate) || getLocalTodayIso()
  if (cycle === "Monthly") return addMonthsClamped(clean, 1)
  if (cycle === "Quarterly") return addMonthsClamped(clean, 3)
  if (cycle === "Yearly") return addMonthsClamped(clean, 12)
  if (cycle === "Custom" && (customDays || 0) > 0) return addDaysLocal(clean, customDays || 30)
  return clean
}

function computeCancelByDate(mode: CancelByMode, renewalIso: string, pickedIso: string): string {
  if (mode === "none") return ""
  if (mode === "pick") return toIsoDate(pickedIso)
  const cleanRen = toIsoDate(renewalIso)
  if (!cleanRen) return ""
  const offset = mode === "1d" ? 1 : mode === "3d" ? 3 : 7
  return addDaysLocal(cleanRen, -offset)
}

function formatMoney(amount: number, currency = "USD"): string {
  const sym = CURRENCY_SYMBOL[currency] || `${currency} `
  return `${sym}${(Number(amount) || 0).toFixed(2)}`
}

function getMonthlyEquiv(item: PaidServiceItem): number {
  const c = Number(item.cost) || 0
  if (item.billingCycle === "Monthly") return c
  if (item.billingCycle === "Quarterly") return c / 3
  if (item.billingCycle === "Yearly") return c / 12
  if (item.billingCycle === "Custom" && (item.customCycleDays || 0) > 0) {
    return (c * 30.4375) / (item.customCycleDays || 30)
  }
  return 0
}

function getYearlyEquiv(item: PaidServiceItem): number {
  const c = Number(item.cost) || 0
  if (item.billingCycle === "Monthly") return c * 12
  if (item.billingCycle === "Quarterly") return c * 4
  if (item.billingCycle === "Yearly") return c
  if (item.billingCycle === "Custom" && (item.customCycleDays || 0) > 0) {
    return (c * 365) / (item.customCycleDays || 30)
  }
  return 0
}

function getEffectiveCancelDaysLeft(item: PaidServiceItem): number | null {
  const mode: CancelByMode = item.cancelByMode || (item.cancelByDate ? "pick" : "none")
  const effCancelDate = computeCancelByDate(mode, item.renewalDate, item.cancelByDate || "")
  if (effCancelDate) return daysBetweenLocalToday(effCancelDate)
  if (item.renewalDate && typeof item.cancelNoticeDays === "number" && item.cancelNoticeDays > 0) {
    const latest = addDaysLocal(item.renewalDate, -item.cancelNoticeDays)
    return daysBetweenLocalToday(latest)
  }
  return null
}

// ============================================================================
// RETRO RICK -> RETRORICK ONE-TIME MIGRATION & DEDUPLICATION HELPERS
// ============================================================================
function isOldRetroRick(name?: string | null): boolean {
  return typeof name === "string" && /^retro\s+rick$/i.test(name.trim())
}

function normalizeRetroRickToken(name: string): string {
  return isOldRetroRick(name) ? "RetroRick" : name
}

function normalizeAccountKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, "")
}

function dedupeRenameAccountArray(arr: string[]): { next: string[]; changed: boolean } {
  let changed = false
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of arr) {
    const renamed = normalizeRetroRickToken(String(raw))
    if (renamed !== raw) changed = true
    const key = renamed.trim().toLowerCase()
    if (!key) continue
    if (seen.has(key)) {
      changed = true
      continue
    }
    seen.add(key)
    out.push(renamed)
  }
  return { next: out, changed }
}

function renameItemAccountEntries(entries: string[]): { next: string[]; changed: boolean } {
  let changed = false
  const next = entries.map((entry) => {
    const parts = String(entry || "").split(",").map((s) => s.trim()).filter(Boolean)
    if (parts.length <= 1) return entry
    const item = parts[0]
    const accts = parts.slice(1)
    const { next: cleanAccts, changed: c } = dedupeRenameAccountArray(accts)
    if (!c) return entry
    changed = true
    return cleanAccts.length > 0 ? `${item}, ${cleanAccts.join(", ")}` : item
  })
  return { next, changed }
}

interface RetroRickScanReport {
  totalAffected: number
  journalProjectCount: number
  sharedOptionsAffected: boolean
  paidServicesCount: number
  agTrackerCount: number
}

function scanRetroRickRecords(): RetroRickScanReport {
  const report: RetroRickScanReport = {
    totalAffected: 0,
    journalProjectCount: 0,
    sharedOptionsAffected: false,
    paidServicesCount: 0,
    agTrackerCount: 0,
  }
  if (typeof window === "undefined") return report

  // 1. Journal projects
  try {
    const raw = localStorage.getItem("projects")
    if (raw) {
      const projects = JSON.parse(raw)
      if (Array.isArray(projects)) {
        for (const p of projects) {
          let hit = false
          for (const f of ["userNames", "googleKeepAccounts"]) {
            if (Array.isArray(p?.[f]) && p[f].some((x: any) => isOldRetroRick(x))) hit = true
          }
          for (const f of ["platforms", "aiAgents", "aiTools", "cloudServices"]) {
            if (Array.isArray(p?.[f]) && renameItemAccountEntries(p[f]).changed) hit = true
          }
          if (hit) report.journalProjectCount += 1
        }
      }
    }
  } catch {}

  // 2. Journal shared options
  try {
    const raw = localStorage.getItem("journal-shared-options")
    if (raw) {
      const parsed = JSON.parse(raw)
      const added = parsed?.added?.["Google Account"]
      if (Array.isArray(added) && added.some((x: any) => isOldRetroRick(x))) {
        report.sharedOptionsAffected = true
      }
    }
  } catch {}

  // 3. Saved paid services
  try {
    const list = loadPaidServices()
    for (const s of list) {
      if (s.accounts.some((a) => isOldRetroRick(a))) report.paidServicesCount += 1
    }
  } catch {}

  // 4. AG Tracker local data
  try {
    const raw = localStorage.getItem("slh-ag-account-tracker-v1")
    if (raw) {
      const parsed = JSON.parse(raw)
      let hits = 0
      if (Array.isArray(parsed?.options?.customGoogleAccounts) && parsed.options.customGoogleAccounts.some((a: any) => isOldRetroRick(a))) {
        hits += 1
      }
      if (parsed?.options?.accountResetHours && Object.keys(parsed.options.accountResetHours).some((k) => isOldRetroRick(k))) {
        hits += 1
      }
      if (Array.isArray(parsed?.trackers)) {
        for (const tr of parsed.trackers) {
          let trHit = false
          if (Array.isArray(tr?.rows)) {
            for (const row of tr.rows) {
              if (isOldRetroRick(row?.label)) trHit = true
              if (Array.isArray(row?.lines)) {
                for (const l of row.lines) {
                  if (isOldRetroRick(l?.googleAccount)) trHit = true
                }
              }
            }
          }
          if (trHit) hits += 1
        }
      }
      report.agTrackerCount = hits
    }
  } catch {}

  report.totalAffected =
    report.journalProjectCount +
    (report.sharedOptionsAffected ? 1 : 0) +
    report.paidServicesCount +
    report.agTrackerCount

  return report
}

function downloadRetroRickBackupSnapshot(): void {
  if (typeof window === "undefined") return
  const snapshot: Record<string, unknown> = {}
  for (const key of ["projects", "journal-shared-options", PAID_SERVICES_STORAGE_KEY, "slh-ag-account-tracker-v1"]) {
    try {
      const raw = localStorage.getItem(key)
      if (raw) snapshot[key] = JSON.parse(raw)
    } catch {}
  }
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `SLH_RetroRick_Backup_${getLocalTodayIso()}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function runRetroRickMigration(): number {
  if (typeof window === "undefined") return 0
  let updatedCount = 0

  // 1. Journal projects (write ONLY if any record actually changed)
  try {
    const raw = localStorage.getItem("projects")
    if (raw) {
      const projects = JSON.parse(raw)
      if (Array.isArray(projects)) {
        let anyProjectChanged = false
        const nextProjects = projects.map((p: any) => {
          let changed = false
          const copy = { ...p }
          for (const f of ["userNames", "googleKeepAccounts"]) {
            if (Array.isArray(copy[f])) {
              const res = dedupeRenameAccountArray(copy[f])
              if (res.changed) {
                copy[f] = res.next
                changed = true
              }
            }
          }
          for (const f of ["platforms", "aiAgents", "aiTools", "cloudServices"]) {
            if (Array.isArray(copy[f])) {
              const res = renameItemAccountEntries(copy[f])
              if (res.changed) {
                copy[f] = res.next
                changed = true
              }
            }
          }
          if (changed) {
            anyProjectChanged = true
            updatedCount += 1
          }
          return copy
        })
        if (anyProjectChanged) {
          localStorage.setItem("projects", JSON.stringify(nextProjects))
        }
      }
    }
  } catch {}

  // 2. Journal shared options
  try {
    const raw = localStorage.getItem("journal-shared-options")
    if (raw) {
      const parsed = JSON.parse(raw)
      const added = parsed?.added?.["Google Account"]
      if (Array.isArray(added)) {
        const res = dedupeRenameAccountArray(added)
        if (res.changed) {
          parsed.added["Google Account"] = res.next
          localStorage.setItem("journal-shared-options", JSON.stringify(parsed))
          updatedCount += 1
        }
      }
    }
  } catch {}

  // 3. Paid services
  try {
    const list = loadPaidServices()
    let anyPaidChanged = false
    const nextList = list.map((s) => {
      const res = dedupeRenameAccountArray(s.accounts)
      if (!res.changed) return s
      anyPaidChanged = true
      updatedCount += 1
      return { ...s, accounts: res.next }
    })
    if (anyPaidChanged) {
      savePaidServices(nextList)
    }
  } catch {}

  // 4. AG Tracker local data
  try {
    const raw = localStorage.getItem("slh-ag-account-tracker-v1")
    if (raw) {
      const parsed = JSON.parse(raw)
      let agChanged = false
      if (Array.isArray(parsed?.options?.customGoogleAccounts)) {
        const res = dedupeRenameAccountArray(parsed.options.customGoogleAccounts)
        if (res.changed) {
          parsed.options.customGoogleAccounts = res.next
          agChanged = true
          updatedCount += 1
        }
      }
      if (parsed?.options?.accountResetHours && typeof parsed.options.accountResetHours === "object") {
        const hrs = { ...parsed.options.accountResetHours }
        let hrsChanged = false
        for (const k of Object.keys(hrs)) {
          if (isOldRetroRick(k)) {
            if (hrs["RetroRick"] === undefined) hrs["RetroRick"] = hrs[k]
            delete hrs[k]
            hrsChanged = true
          }
        }
        if (hrsChanged) {
          parsed.options.accountResetHours = hrs
          agChanged = true
          updatedCount += 1
        }
      }
      if (Array.isArray(parsed?.trackers)) {
        for (const tr of parsed.trackers) {
          let trHit = false
          if (Array.isArray(tr?.rows)) {
            for (const row of tr.rows) {
              if (isOldRetroRick(row?.label)) {
                row.label = "RetroRick"
                trHit = true
              }
              if (Array.isArray(row?.lines)) {
                for (const l of row.lines) {
                  if (isOldRetroRick(l?.googleAccount)) {
                    l.googleAccount = "RetroRick"
                    trHit = true
                  }
                }
              }
            }
          }
          if (trHit) {
            agChanged = true
            updatedCount += 1
          }
        }
      }
      if (agChanged) {
        localStorage.setItem("slh-ag-account-tracker-v1", JSON.stringify(parsed))
      }
    }
  } catch {}

  try {
    localStorage.setItem(RETRO_RICK_MIGRATED_KEY, "done")
  } catch {}
  return updatedCount
}

export function loadPaidServices(): PaidServiceItem[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(PAID_SERVICES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((x) => x && typeof x.id === "string" && typeof x.name === "string")
      .map((x) => ({
        ...x,
        accounts: Array.isArray(x.accounts) ? x.accounts : [],
        linkedProjects: Array.isArray(x.linkedProjects) ? x.linkedProjects : [],
        currency: x.currency || "USD",
        remindDaysBefore: typeof x.remindDaysBefore === "number" ? x.remindDaysBefore : 7,
        dateInitiated: x.dateInitiated || "",
        renewalDate: x.renewalDate || "",
        cancelByMode: x.cancelByMode || (x.cancelByDate ? "pick" : "none"),
        plan: x.plan || "",
        url: x.url || "",
        notes: x.notes || "",
      }))
  } catch {
    return []
  }
}

export function savePaidServices(items: PaidServiceItem[]): boolean {
  if (typeof window === "undefined") return false
  try {
    localStorage.setItem(PAID_SERVICES_STORAGE_KEY, JSON.stringify(items))
    window.dispatchEvent(new CustomEvent(PAID_SERVICES_EVENT))
    return true
  } catch {
    return false
  }
}

/** Read-only suggestions gathered from Journal records/shared options + AG Tracker localStorage (merges Retro Rick -> RetroRick in UI chips) */
function collectReadOnlyContext(): {
  serviceNames: string[]
  accountNames: string[]
  journalProjects: PaidLinkedProject[]
} {
  const serviceSet = new Set<string>([
    ...defaultAiAgents,
    ...defaultPlatforms,
    ...defaultAiTools,
    ...defaultCloudServices,
  ])
  const accountMap = new Map<string, string>()
  const addAccount = (raw?: string) => {
    if (typeof raw !== "string") return
    const clean = normalizeRetroRickToken(raw.trim())
    if (!clean) return
    const k = normalizeAccountKey(clean)
    if (!accountMap.has(k)) accountMap.set(k, clean)
  }
  for (const a of defaultAccounts) addAccount(a)

  const journalProjects: PaidLinkedProject[] = []

  if (typeof window !== "undefined") {
    try {
      const rawProjects = localStorage.getItem("projects")
      if (rawProjects) {
        const parsed = JSON.parse(rawProjects)
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (p?.id && p?.appName) {
              journalProjects.push({ id: String(p.id), name: String(p.appName) })
            }
          }
          journalProjects.sort((a, b) => a.name.localeCompare(b.name))
        }
      }
    } catch {}

    try {
      const rawShared = localStorage.getItem("journal-shared-options")
      if (rawShared) {
        const parsed = JSON.parse(rawShared)
        const added = parsed?.added || {}
        for (const k of ["Platforms", "AI Agents", "AI Tools", "Cloud Services"]) {
          if (Array.isArray(added[k])) {
            for (const v of added[k]) if (typeof v === "string" && v.trim()) serviceSet.add(v.trim())
          }
        }
        if (Array.isArray(added["Google Account"])) {
          for (const a of added["Google Account"]) addAccount(a)
        }
      }
    } catch {}

    try {
      const rawAgents = localStorage.getItem("slh-ag-tracker-agents")
      if (rawAgents) {
        const parsed = JSON.parse(rawAgents)
        if (Array.isArray(parsed)) {
          for (const ag of parsed) {
            const name = typeof ag === "string" ? ag : ag?.name
            if (typeof name === "string" && name.trim()) serviceSet.add(name.trim())
          }
        }
      }
    } catch {}

    try {
      const rawTracker = localStorage.getItem("slh-ag-account-tracker-v1")
      if (rawTracker) {
        const parsed = JSON.parse(rawTracker)
        if (Array.isArray(parsed?.options?.customGoogleAccounts)) {
          for (const a of parsed.options.customGoogleAccounts) addAccount(a)
        }
        if (Array.isArray(parsed?.trackers)) {
          for (const tr of parsed.trackers) {
            if (Array.isArray(tr?.rows)) {
              for (const row of tr.rows) {
                addAccount(row?.label)
                if (Array.isArray(row?.lines)) {
                  for (const line of row.lines) addAccount(line?.googleAccount)
                }
              }
            }
          }
        }
      }
    } catch {}
  }

  return {
    serviceNames: Array.from(serviceSet).sort((a, b) => a.localeCompare(b)),
    accountNames: Array.from(accountMap.values()).sort((a, b) => a.localeCompare(b)),
    journalProjects,
  }
}

interface PaidServicesModalProps {
  isOpen: boolean
  onClose: () => void
  source: "journal" | "ag-tracker"
}

const makeEmptyForm = (): Omit<PaidServiceItem, "id" | "updatedAt"> => {
  const todayIso = getLocalTodayIso()
  return {
    name: "",
    type: "AI Agent",
    accounts: [],
    linkedProjects: [],
    plan: "",
    cost: 0,
    currency: "USD",
    billingCycle: "Monthly",
    customCycleDays: 30,
    status: "Active",
    dateInitiated: todayIso,
    renewalDate: computeAutoRenewalDate(todayIso, "Monthly"),
    autoRenew: true,
    trialEndDate: "",
    cancelByMode: "none",
    cancelByDate: "",
    cancelNoticeDays: undefined,
    paymentMethod: "",
    billingEmail: "",
    url: "",
    usageLimit: "",
    notes: "",
    remindDaysBefore: 7,
    priceHistory: [],
    renewalHistory: [],
  }
}

export default function PaidServicesModal({
  isOpen,
  onClose,
  source,
}: PaidServicesModalProps) {
  const [services, setServices] = useState<PaidServiceItem[]>([])
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [accountFilter, setAccountFilter] = useState<string>("all")
  const [aiOnlyChip, setAiOnlyChip] = useState<boolean>(source === "ag-tracker")
  const [statusMessage, setStatusMessage] = useState<string>("")

  // One-time Retro Rick -> RetroRick confirm dialog state
  const [retroRickScan, setRetroRickScan] = useState<RetroRickScanReport | null>(null)
  const [showRetroPrompt, setShowRetroPrompt] = useState(false)

  // Add/Edit form state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<Omit<PaidServiceItem, "id" | "updatedAt">>(makeEmptyForm)
  const [renewalTouchedByUser, setRenewalTouchedByUser] = useState(false)
  const [customTypeText, setCustomTypeText] = useState("")
  const [costText, setCostText] = useState("")
  const [customAcctInput, setCustomAcctInput] = useState("")
  const [projectSearch, setProjectSearch] = useState("")
  const [formError, setFormError] = useState("")
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const showFormRef = useRef(showForm)
  showFormRef.current = showForm

  const { serviceNames, accountNames, journalProjects } = useMemo(
    () => (isOpen ? collectReadOnlyContext() : { serviceNames: [], accountNames: [], journalProjects: [] }),
    [isOpen]
  )

  useEffect(() => {
    if (!isOpen) return
    setServices(loadPaidServices())
    setAiOnlyChip(source === "ag-tracker")
    setTypeFilter("all")
    setStatusFilter("all")
    setAccountFilter("all")
    setSearch("")
    setShowForm(false)
    setEditingId(null)
    setFormError("")
    setStatusMessage("")

    // Check one-time Retro Rick -> RetroRick migration (only if never completed)
    try {
      const done = localStorage.getItem(RETRO_RICK_MIGRATED_KEY)
      if (!done) {
        const scan = scanRetroRickRecords()
        if (scan.totalAffected > 0) {
          setRetroRickScan(scan)
          setShowRetroPrompt(true)
        }
      }
    } catch {}

    const onSync = () => setServices(loadPaidServices())
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showFormRef.current) {
        onCloseRef.current()
      }
    }
    window.addEventListener(PAID_SERVICES_EVENT, onSync)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener(PAID_SERVICES_EVENT, onSync)
      window.removeEventListener("keydown", onKey)
    }
  }, [isOpen, source])

  const allTypesInList = useMemo(() => {
    const s = new Set<string>(DEFAULT_PAID_SERVICE_TYPES)
    for (const item of services) if (item.type) s.add(item.type)
    return Array.from(s)
  }, [services])

  const allAccountsInList = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of services) {
      for (const a of item.accounts) {
        const norm = normalizeRetroRickToken(a)
        const k = normalizeAccountKey(norm)
        if (!map.has(k)) map.set(k, norm)
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [services])

  const visibleJournalProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase()
    if (!q) return journalProjects
    return journalProjects.filter((p) => p.name.toLowerCase().includes(q))
  }, [journalProjects, projectSearch])

  const allVisibleProjectsSelected = useMemo(() => {
    if (visibleJournalProjects.length === 0) return false
    const selectedIds = new Set((form.linkedProjects || []).map((p) => p.id))
    return visibleJournalProjects.every((p) => selectedIds.has(p.id))
  }, [visibleJournalProjects, form.linkedProjects])

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase()
    return services
      .filter((s) => {
        if (aiOnlyChip && !AI_FILTER_TYPES.includes(s.type)) return false
        if (typeFilter !== "all" && s.type !== typeFilter) return false
        if (statusFilter !== "all" && s.status !== statusFilter) return false
        if (accountFilter !== "all" && !s.accounts.some((a) => normalizeAccountKey(normalizeRetroRickToken(a)) === normalizeAccountKey(accountFilter))) {
          return false
        }
        if (!q) return true
        return (
          s.name.toLowerCase().includes(q) ||
          s.type.toLowerCase().includes(q) ||
          s.plan.toLowerCase().includes(q) ||
          s.accounts.some((a) => a.toLowerCase().includes(q)) ||
          (s.linkedProjects || []).some((p) => p.name.toLowerCase().includes(q)) ||
          (s.notes || "").toLowerCase().includes(q) ||
          (s.usageLimit || "").toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const da = toIsoDate(a.renewalDate) || "9999-12-31"
        const db = toIsoDate(b.renewalDate) || "9999-12-31"
        return da.localeCompare(db) || a.name.localeCompare(b.name)
      })
  }, [services, aiOnlyChip, typeFilter, statusFilter, accountFilter, search])

  const totals = useMemo(() => {
    const activeAll = services.filter((s) => s.status === "Active" || s.status === "Free trial")
    const monthly = activeAll.reduce((sum, s) => sum + getMonthlyEquiv(s), 0)
    const yearly = activeAll.reduce((sum, s) => sum + getYearlyEquiv(s), 0)
    const renewing30 = activeAll.filter((s) => {
      const d = daysBetweenLocalToday(s.renewalDate)
      return d !== null && d >= 0 && d <= 30
    }).length
    const reminderAlerts = activeAll.filter((s) => {
      const d = daysBetweenLocalToday(s.renewalDate)
      return d !== null && d <= (s.remindDaysBefore ?? 7)
    }).length
    return {
      totalCount: services.length,
      activeCount: activeAll.length,
      monthly,
      yearly,
      renewing30,
      reminderAlerts,
    }
  }, [services])

  // Merge account chips cleanly (deduping Retro Rick -> RetroRick in UI) — MUST be above early return!
  const formAccountChips = useMemo(() => {
    const map = new Map<string, string>()
    for (const a of [...accountNames, ...form.accounts]) {
      const clean = normalizeRetroRickToken(a)
      const k = normalizeAccountKey(clean)
      if (!map.has(k)) map.set(k, clean)
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [accountNames, form.accounts])

  if (!isOpen || typeof document === "undefined") return null

  const openAddForm = () => {
    setEditingId(null)
    setForm(makeEmptyForm())
    setRenewalTouchedByUser(false)
    setCustomTypeText("")
    setCostText("")
    setCustomAcctInput("")
    setProjectSearch("")
    setFormError("")
    setShowForm(true)
  }

  const openEditForm = (item: PaidServiceItem) => {
    const isBuiltInType = (DEFAULT_PAID_SERVICE_TYPES as readonly string[]).includes(item.type)
    const derivedCancelMode: CancelByMode = item.cancelByMode || (item.cancelByDate ? "pick" : "none")
    // Merge Retro Rick -> RetroRick in UI chips only (never writes until user clicks Save)
    const uiAccounts = dedupeRenameAccountArray(item.accounts).next
    setEditingId(item.id)
    setForm({
      name: item.name,
      type: isBuiltInType ? item.type : "__custom__",
      accounts: uiAccounts,
      linkedProjects: [...(item.linkedProjects || [])],
      plan: item.plan || "",
      cost: item.cost,
      currency: item.currency || "USD",
      billingCycle: item.billingCycle || "Monthly",
      customCycleDays: item.customCycleDays || 30,
      status: item.status || "Active",
      dateInitiated: item.dateInitiated || "",
      renewalDate: item.renewalDate || "",
      autoRenew: Boolean(item.autoRenew),
      trialEndDate: item.trialEndDate || "",
      cancelByMode: derivedCancelMode,
      cancelByDate: item.cancelByDate || "",
      cancelNoticeDays: item.cancelNoticeDays,
      paymentMethod: item.paymentMethod || "",
      billingEmail: item.billingEmail || "",
      url: item.url || "",
      usageLimit: item.usageLimit || "",
      notes: item.notes || "",
      remindDaysBefore: item.remindDaysBefore ?? 7,
      priceHistory: [...(item.priceHistory || [])],
      renewalHistory: [...(item.renewalHistory || [])],
    })
    setRenewalTouchedByUser(Boolean(item.renewalDate))
    setCustomTypeText(isBuiltInType ? "" : item.type)
    setCostText(String(item.cost))
    setCustomAcctInput("")
    setProjectSearch("")
    setFormError("")
    setShowForm(true)
  }

  const handleDateInitiatedChange = (nextInitIso: string) => {
    setForm((prev) => {
      const nextRenewal = !renewalTouchedByUser || !prev.renewalDate
        ? computeAutoRenewalDate(nextInitIso, prev.billingCycle)
        : prev.renewalDate
      const nextCancel =
        prev.cancelByMode && prev.cancelByMode !== "none" && prev.cancelByMode !== "pick"
          ? computeCancelByDate(prev.cancelByMode, nextRenewal, "")
          : prev.cancelByDate || ""
      return {
        ...prev,
        dateInitiated: nextInitIso,
        renewalDate: nextRenewal,
        cancelByDate: nextCancel,
      }
    })
  }

  const handleBillingCycleChange = (nextCycle: PaidBillingCycle) => {
    setForm((prev) => {
      const nextRenewal = !renewalTouchedByUser || !prev.renewalDate
        ? computeAutoRenewalDate(prev.dateInitiated, nextCycle)
        : prev.renewalDate
      const nextCancel =
        prev.cancelByMode && prev.cancelByMode !== "none" && prev.cancelByMode !== "pick"
          ? computeCancelByDate(prev.cancelByMode, nextRenewal, "")
          : prev.cancelByDate || ""
      return {
        ...prev,
        billingCycle: nextCycle,
        renewalDate: nextRenewal,
        cancelByDate: nextCancel,
      }
    })
  }

  const handleRenewalDateChange = (nextRenewalIso: string) => {
    setRenewalTouchedByUser(Boolean(nextRenewalIso))
    setForm((prev) => {
      const nextCancel =
        prev.cancelByMode && prev.cancelByMode !== "none" && prev.cancelByMode !== "pick"
          ? computeCancelByDate(prev.cancelByMode, nextRenewalIso, "")
          : prev.cancelByDate || ""
      return {
        ...prev,
        renewalDate: nextRenewalIso,
        cancelByDate: nextCancel,
      }
    })
  }

  const handleCancelByModeChange = (mode: CancelByMode) => {
    setForm((prev) => ({
      ...prev,
      cancelByMode: mode,
      cancelByDate: computeCancelByDate(mode, prev.renewalDate, prev.cancelByDate || ""),
    }))
  }

  const handleDuplicate = (item: PaidServiceItem) => {
    const copy: PaidServiceItem = {
      ...item,
      id: `ps-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${item.name} (Copy)`,
      updatedAt: new Date().toISOString(),
    }
    const next = [...services, copy]
    if (savePaidServices(next)) {
      setServices(next)
      setStatusMessage(`Duplicated "${item.name}".`)
    }
  }

  const handleMarkRenewed = (item: PaidServiceItem) => {
    const nextDate = advanceDateByCycle(item.renewalDate, item.billingCycle, item.customCycleDays)
    const todayIso = getLocalTodayIso()
    const mode: CancelByMode = item.cancelByMode || (item.cancelByDate ? "pick" : "none")
    const nextCancelDate =
      mode !== "none" && mode !== "pick"
        ? computeCancelByDate(mode, nextDate, "")
        : item.cancelByDate || ""
    const updated: PaidServiceItem = {
      ...item,
      renewalDate: nextDate,
      cancelByDate: nextCancelDate,
      renewalHistory: [...(item.renewalHistory || []), `${todayIso} → ${nextDate}`].slice(-12),
      updatedAt: new Date().toISOString(),
    }
    const nextList = services.map((s) => (s.id === item.id ? updated : s))
    if (savePaidServices(nextList)) {
      setServices(nextList)
      setStatusMessage(`Marked "${item.name}" renewed — next renewal ${formatDate(nextDate)}.`)
    }
  }

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")

    const cleanName = form.name.trim()
    if (!cleanName) {
      setFormError("Service name is required.")
      return
    }
    const finalType = form.type === "__custom__" ? customTypeText.trim() : form.type
    if (!finalType) {
      setFormError("Please select or enter a Service type.")
      return
    }
    const parsedCost = parseFloat(costText)
    if (costText.trim() === "" || isNaN(parsedCost) || parsedCost < 0) {
      setFormError("Please enter a valid non-negative cost.")
      return
    }
    const initIso = toIsoDate(form.dateInitiated)
    if (!initIso) {
      setFormError("Date initiated must be a valid MM-DD-YYYY date.")
      return
    }
    const renewIso = toIsoDate(form.renewalDate)
    if (!renewIso) {
      setFormError("Next renewal date must be a valid MM-DD-YYYY date.")
      return
    }
    if (form.status === "Free trial" && form.trialEndDate && !toIsoDate(form.trialEndDate)) {
      setFormError("Trial end date must be a valid MM-DD-YYYY date.")
      return
    }
    const cancelMode: CancelByMode = form.cancelByMode || "none"
    const resolvedCancelDate = computeCancelByDate(cancelMode, renewIso, form.cancelByDate || "")
    if (cancelMode === "pick" && form.cancelByDate && !toIsoDate(form.cancelByDate)) {
      setFormError("Cancel-by date must be a valid MM-DD-YYYY date.")
      return
    }
    if (form.url.trim()) {
      try {
        const u = new URL(form.url.trim())
        if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad")
      } catch {
        setFormError("Manage/cancel URL must start with http:// or https://")
        return
      }
    }
    if (form.paymentMethod && /\d{13,19}/.test(form.paymentMethod.replace(/[\s-]/g, ""))) {
      setFormError("Never enter full card numbers — use a label like 'Visa ending 1234'.")
      return
    }

    const finalCost = Math.round(parsedCost * 100) / 100
    const nowIso = new Date().toISOString()
    const todayLocal = getLocalTodayIso()
    const existing = editingId ? services.find((s) => s.id === editingId) : null

    let priceHistory = [...(form.priceHistory || [])]
    if (existing && existing.cost !== finalCost) {
      priceHistory = [
        ...priceHistory,
        {
          cost: existing.cost,
          currency: existing.currency || "USD",
          date: todayLocal,
        },
      ].slice(-10)
    }

    const nextItem: PaidServiceItem = {
      id: editingId || `ps-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      type: finalType,
      accounts: dedupeRenameAccountArray(form.accounts).next,
      linkedProjects: (form.linkedProjects || []).filter((p) => p && p.id && p.name),
      plan: form.plan.trim(),
      cost: finalCost,
      currency: form.currency || "USD",
      billingCycle: form.billingCycle,
      customCycleDays: form.billingCycle === "Custom" ? Math.max(1, Number(form.customCycleDays) || 30) : undefined,
      status: form.status,
      dateInitiated: initIso,
      renewalDate: renewIso,
      autoRenew: Boolean(form.autoRenew),
      trialEndDate: form.status === "Free trial" ? toIsoDate(form.trialEndDate || "") : "",
      cancelByMode: cancelMode,
      cancelByDate: resolvedCancelDate,
      cancelNoticeDays:
        form.cancelNoticeDays !== undefined && !isNaN(Number(form.cancelNoticeDays)) && Number(form.cancelNoticeDays) > 0
          ? Math.round(Number(form.cancelNoticeDays))
          : undefined,
      paymentMethod: (form.paymentMethod || "").trim(),
      billingEmail: (form.billingEmail || "").trim(),
      url: form.url.trim(),
      usageLimit: (form.usageLimit || "").trim(),
      notes: form.notes.trim(),
      remindDaysBefore: Math.max(0, Math.round(Number(form.remindDaysBefore) || 0)),
      priceHistory,
      renewalHistory: form.renewalHistory || [],
      updatedAt: nowIso,
    }

    const nextList = editingId
      ? services.map((s) => (s.id === editingId ? nextItem : s))
      : [...services, nextItem]

    if (!savePaidServices(nextList)) {
      setFormError("Could not save to browser storage. Existing entries were preserved.")
      return
    }
    setServices(nextList)
    setShowForm(false)
    setEditingId(null)
    setStatusMessage(editingId ? `Updated "${cleanName}".` : `Added "${cleanName}".`)
  }

  const handleDelete = (item: PaidServiceItem) => {
    if (!window.confirm(`Delete "${item.name}" from Paid Accounts & Services?`)) return
    const nextList = services.filter((s) => s.id !== item.id)
    if (savePaidServices(nextList)) {
      setServices(nextList)
      setStatusMessage(`Deleted "${item.name}".`)
    }
  }

  const toggleFormAccount = (acct: string) => {
    const clean = normalizeRetroRickToken(acct)
    setForm((prev) => ({
      ...prev,
      accounts: prev.accounts.some((a) => normalizeAccountKey(a) === normalizeAccountKey(clean))
        ? prev.accounts.filter((a) => normalizeAccountKey(a) !== normalizeAccountKey(clean))
        : [...prev.accounts, clean],
    }))
  }

  // Case- and space-insensitive dedupe when adding a custom account
  const addCustomFormAccount = () => {
    const raw = customAcctInput.trim()
    if (!raw) return
    const normalized = normalizeRetroRickToken(raw)
    const key = normalizeAccountKey(normalized)
    const allKnown = Array.from(new Set([...accountNames, ...form.accounts]))
    const existingMatch = allKnown.find((a) => normalizeAccountKey(a) === key)
    const target = existingMatch || normalized
    if (!form.accounts.some((a) => normalizeAccountKey(a) === normalizeAccountKey(target))) {
      setForm((prev) => ({ ...prev, accounts: [...prev.accounts, target] }))
    }
    setCustomAcctInput("")
  }

  const toggleFormProject = (proj: PaidLinkedProject) => {
    setForm((prev) => {
      const list = prev.linkedProjects || []
      const exists = list.some((p) => p.id === proj.id)
      return {
        ...prev,
        linkedProjects: exists ? list.filter((p) => p.id !== proj.id) : [...list, proj],
      }
    })
  }

  // "Select all" / "Deselect all" button — ticks real project ids only, NEVER stores "ALL"
  const handleToggleAllVisibleProjects = () => {
    if (visibleJournalProjects.length === 0) return
    setForm((prev) => {
      const current = prev.linkedProjects || []
      const visibleIds = new Set(visibleJournalProjects.map((p) => p.id))
      if (allVisibleProjectsSelected) {
        return { ...prev, linkedProjects: current.filter((p) => !visibleIds.has(p.id)) }
      }
      const existingIds = new Set(current.map((p) => p.id))
      const toAdd = visibleJournalProjects.filter((p) => !existingIds.has(p.id))
      return { ...prev, linkedProjects: [...current, ...toAdd] }
    })
  }

  const handleExportCsv = () => {
    const headers = [
      "Service Name",
      "Type",
      "Plan",
      "Cost",
      "Currency",
      "Billing Cycle",
      "Monthly Equiv",
      "Yearly Equiv",
      "Status",
      "Date Initiated",
      "Next Renewal",
      "Cancel-By Date",
      "Auto-Renew",
      "Accounts",
      "Linked Projects",
      "Payment Method",
      "Billing Email",
      "Manage URL",
      "Usage Limit",
      "Notes",
    ]
    const rows = filteredServices.map((s) =>
      [
        s.name,
        s.type,
        s.plan,
        s.cost.toFixed(2),
        s.currency,
        s.billingCycle,
        getMonthlyEquiv(s).toFixed(2),
        getYearlyEquiv(s).toFixed(2),
        s.status,
        formatDate(s.dateInitiated),
        formatDate(s.renewalDate),
        formatDate(s.cancelByDate || ""),
        s.autoRenew ? "Yes" : "No",
        s.accounts.join("; "),
        (s.linkedProjects || []).map((p) => p.name).join("; "),
        s.paymentMethod || "",
        s.billingEmail || "",
        s.url || "",
        s.usageLimit || "",
        s.notes || "",
      ]
        .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
        .join(",")
    )
    const csv = [headers.join(","), ...rows].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `Paid_Accounts_Services_${getLocalTodayIso()}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(services, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `Paid_Accounts_Services_${getLocalTodayIso()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const incoming: any[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.["journal-paid-services"])
          ? parsed["journal-paid-services"]
          : []
      if (incoming.length === 0) {
        setStatusMessage("No paid services found in that JSON file.")
        return
      }
      const existingIds = new Set(services.map((s) => s.id))
      const existingKeys = new Set(
        services.map((s) => `${s.name.toLowerCase()}__${[...s.accounts].sort().join(",").toLowerCase()}`)
      )
      const toAdd: PaidServiceItem[] = []
      for (const raw of incoming) {
        if (!raw || typeof raw.name !== "string" || !raw.name.trim()) continue
        const accts = Array.isArray(raw.accounts) ? raw.accounts.map(String) : []
        const key = `${raw.name.trim().toLowerCase()}__${[...accts].sort().join(",").toLowerCase()}`
        if ((raw.id && existingIds.has(raw.id)) || existingKeys.has(key)) continue
        existingKeys.add(key)
        toAdd.push({
          ...makeEmptyForm(),
          ...raw,
          id: typeof raw.id === "string" && raw.id ? raw.id : `ps-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: raw.name.trim(),
          accounts: accts,
          cost: Math.max(0, Number(raw.cost) || 0),
          cancelByMode: raw.cancelByMode || (raw.cancelByDate ? "pick" : "none"),
          updatedAt: raw.updatedAt || new Date().toISOString(),
        })
      }
      if (toAdd.length === 0) {
        setStatusMessage("All services in that file already exist (no duplicates added).")
        return
      }
      const merged = [...services, ...toAdd]
      if (savePaidServices(merged)) {
        setServices(merged)
        setStatusMessage(`Imported ${toAdd.length} new service${toAdd.length === 1 ? "" : "s"} (merged without duplicates).`)
      }
    } catch {
      setStatusMessage("Invalid JSON file — existing entries were unchanged.")
    }
  }

  const handlePrint = () => {
    const win = window.open("", "_blank")
    if (!win) return
    const esc = (s: string) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
    const rowsHtml = filteredServices
      .map(
        (s) => `<tr>
          <td><strong>${esc(s.name)}</strong>${s.plan ? `<br/><span style="font-size:9pt;color:#475569;">${esc(s.plan)}</span>` : ""}</td>
          <td>${esc(s.type)}</td>
          <td>${esc(s.accounts.join(", ") || "—")}</td>
          <td>${formatMoney(s.cost, s.currency)} / ${esc(s.billingCycle)}<br/><span style="font-size:8.5pt;color:#475569;">${formatMoney(getMonthlyEquiv(s), s.currency)}/mo</span></td>
          <td>${esc(s.status)}</td>
          <td>${esc(formatDate(s.renewalDate) || "—")}${s.autoRenew ? " (Auto)" : ""}</td>
          <td>${esc(s.paymentMethod || "—")}</td>
          <td>${esc(s.notes || "—")}</td>
        </tr>`
      )
      .join("")
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Paid Accounts & Services</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 10pt; color: #0f172a; margin: 20px; }
        h1 { margin: 0 0 4px; font-size: 16pt; }
        .sub { font-size: 9.5pt; color: #475569; margin-bottom: 12px; }
        table { width: 100%; border-collapse: collapse; font-size: 9pt; }
        th { background: #1e293b; color: #fff; text-align: left; padding: 6px; border: 1px solid #1e293b; }
        td { padding: 6px; border: 1px solid #cbd5e1; vertical-align: top; }
      </style></head><body>
      <h1>Paid Accounts &amp; Services</h1>
      <div class="sub">Active: ${totals.activeCount} &bull; Monthly: ${formatMoney(totals.monthly)}/mo &bull; Yearly: ${formatMoney(totals.yearly)}/yr &bull; Renewing ≤30d: ${totals.renewing30} &bull; Printed ${new Date().toLocaleDateString()}</div>
      <table><thead><tr><th>Service &amp; Plan</th><th>Type</th><th>Accounts</th><th>Cost</th><th>Status</th><th>Next Renewal</th><th>Payment</th><th>Notes</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="8">No services listed.</td></tr>'}</tbody></table>
      <script>window.onload=function(){window.print();}</script></body></html>`)
    win.document.close()
  }

  const formCancelMode: CancelByMode = form.cancelByMode || "none"
  const computedCancelByIso = computeCancelByDate(formCancelMode, form.renewalDate, form.cancelByDate || "")
  const noticeLatestCancelIso =
    formCancelMode === "none" && form.cancelNoticeDays && form.cancelNoticeDays > 0 && form.renewalDate
      ? addDaysLocal(form.renewalDate, -form.cancelNoticeDays)
      : ""

  return createPortal(
    <div
      className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        if (showForm) return
        onCloseRef.current()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Paid Accounts and Services"
    >
      <div
        className="w-full h-full sm:h-auto sm:max-w-5xl sm:max-h-[92vh] bg-[#111827] border-0 sm:border border-white/15 rounded-none sm:rounded-2xl shadow-2xl text-gray-100 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#0b1120] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <CreditCard className="h-5 w-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">Paid Accounts &amp; Services</h2>
              <p className="text-[11px] text-gray-400">
                Shared across App Development Journal &amp; AG Tracker
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJson}
              className="hidden"
            />
            <HealthTooltip content="Import paid services from a JSON file (merges without duplicates)">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                aria-label="Import paid services JSON"
                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Import</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Export visible paid services as a CSV spreadsheet">
              <button
                type="button"
                onClick={handleExportCsv}
                aria-label="Export CSV"
                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Export all paid services as a JSON backup">
              <button
                type="button"
                onClick={handleExportJson}
                aria-label="Export JSON"
                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">JSON</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Print visible paid services">
              <button
                type="button"
                onClick={handlePrint}
                aria-label="Print paid services"
                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Print</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Add a new paid account or subscription">
              <button
                type="button"
                onClick={openAddForm}
                aria-label="Add service"
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add service</span>
              </button>
            </HealthTooltip>
            <HealthTooltip content="Close Paid Accounts & Services">
              <button
                type="button"
                onClick={() => onCloseRef.current()}
                aria-label="Close Paid Accounts and Services"
                className="h-8 w-8 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </HealthTooltip>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-4 py-2.5 bg-[#0f172a] border-b border-white/10 shrink-0">
          <HealthTooltip content="Total monthly cost across all Active and Free trial services (Quarterly ÷ 3, Yearly ÷ 12)">
            <div tabIndex={0} className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
              <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">Total Monthly</div>
              <div className="text-sm font-bold text-emerald-300">{formatMoney(totals.monthly)}/mo</div>
            </div>
          </HealthTooltip>
          <HealthTooltip content="Total yearly cost across all Active and Free trial services (Monthly × 12, Quarterly × 4)">
            <div tabIndex={0} className="px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/25">
              <div className="text-[10px] uppercase tracking-wider text-blue-300/80">Total Yearly</div>
              <div className="text-sm font-bold text-blue-300">{formatMoney(totals.yearly)}/yr</div>
            </div>
          </HealthTooltip>
          <HealthTooltip content="Active and Free trial services out of all tracked services">
            <div tabIndex={0} className="px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/10">
              <div className="text-[10px] uppercase tracking-wider text-gray-400">Active</div>
              <div className="text-sm font-bold text-white">
                {totals.activeCount} <span className="text-xs text-gray-400 font-normal">/ {totals.totalCount}</span>
              </div>
            </div>
          </HealthTooltip>
          <HealthTooltip content="Active services renewing within 30 days, plus count currently inside their Remind-me window">
            <div tabIndex={0} className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25">
              <div className="text-[10px] uppercase tracking-wider text-amber-300/80">Renewing ≤30d</div>
              <div className="text-sm font-bold text-amber-200 flex items-center gap-2">
                <span>{totals.renewing30}</span>
                {totals.reminderAlerts > 0 && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/25 text-[10px] text-amber-100">
                    <Bell className="h-2.5 w-2.5" /> {totals.reminderAlerts} due
                  </span>
                )}
              </div>
            </div>
          </HealthTooltip>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 min-h-0">
          {/* One-time Retro Rick -> RetroRick Confirm Dialog */}
          {showRetroPrompt && retroRickScan && retroRickScan.totalAffected > 0 && (
            <div
              role="alertdialog"
              aria-label="Account name cleanup confirmation"
              className="p-3 rounded-xl bg-amber-950/40 border border-amber-400/50 space-y-2"
            >
              <div className="flex items-start gap-2 text-xs text-amber-100">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {retroRickScan.totalAffected} record{retroRickScan.totalAffected === 1 ? "" : "s"} will be updated: Retro Rick → RetroRick. Download a backup first?
                  </p>
                  <p className="text-[11px] text-amber-200/80 mt-0.5">
                    Only records containing &ldquo;Retro Rick&rdquo; are touched (duplicates merged into a single RetroRick). Cancel leaves stored data untouched.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadRetroRickBackupSnapshot}
                  className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  <span>Download backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const count = runRetroRickMigration()
                    setServices(loadPaidServices())
                    setShowRetroPrompt(false)
                    setStatusMessage(`Updated ${count} record${count === 1 ? "" : "s"}: Retro Rick → RetroRick.`)
                  }}
                  className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  Proceed
                </button>
                <button
                  type="button"
                  onClick={() => setShowRetroPrompt(false)}
                  className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-gray-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {statusMessage && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200">
              <span>{statusMessage}</span>
              <button type="button" onClick={() => setStatusMessage("")} aria-label="Dismiss message" className="text-emerald-300 hover:text-white cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Add / Edit Form */}
          {showForm && (
            <form onSubmit={handleSaveForm} className="p-3.5 sm:p-4 rounded-xl bg-[#0b1120] border border-emerald-500/35 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <h3 className="text-sm font-bold text-emerald-300">
                  {editingId ? "Edit Service" : "Add Paid Account / Service"}
                </h3>
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setEditingId(null); setFormError("") }}
                  className="text-xs text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {formError && (
                <div role="alert" className="px-3 py-2 rounded-lg bg-red-500/20 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Row 1: Name, Type, Plan */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <HealthTooltip content="Name of the paid service, AI agent, platform, or subscription (suggestions come from your Journal and AG Tracker)">
                    <label htmlFor="ps-name" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Service name *
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-name"
                    type="text"
                    required
                    list="paid-service-name-suggestions"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. ChatGPT Plus, Claude Pro, Supabase"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <datalist id="paid-service-name-suggestions">
                    {serviceNames.map((n) => <option key={n} value={n} />)}
                  </datalist>
                </div>
                <div>
                  <HealthTooltip content="Category of service. AI Agent, Platform, and AI Tool match the AG Tracker's 'AI Agents & Platforms' quick filter.">
                    <label htmlFor="ps-type" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Type *
                    </label>
                  </HealthTooltip>
                  <select
                    id="ps-type"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {DEFAULT_PAID_SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    <option value="__custom__">Custom…</option>
                  </select>
                  {form.type === "__custom__" && (
                    <input
                      type="text"
                      value={customTypeText}
                      onChange={(e) => setCustomTypeText(e.target.value)}
                      placeholder="Enter custom type..."
                      className="mt-1.5 w-full h-8 px-2.5 rounded-lg bg-[#1e293b] border border-emerald-500/40 text-xs text-white"
                    />
                  )}
                </div>
                <div>
                  <HealthTooltip content="Subscription tier or plan name (e.g. Pro, Plus, Team, Hobby)">
                    <label htmlFor="ps-plan" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Plan / tier
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-plan"
                    type="text"
                    value={form.plan}
                    onChange={(e) => setForm({ ...form, plan: e.target.value })}
                    placeholder="Pro, Plus, Team..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Row 2: Cost, Currency, Billing Cycle, Status */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <HealthTooltip content="Amount billed per cycle (non-negative). Editing cost saves the previous price in a lightweight price history.">
                    <label htmlFor="ps-cost" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Cost *
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={costText}
                    onChange={(e) => setCostText(e.target.value)}
                    placeholder="20.00"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <HealthTooltip content="Currency for this service's cost">
                    <label htmlFor="ps-currency" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Currency
                    </label>
                  </HealthTooltip>
                  <select
                    id="ps-currency"
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {CURRENCY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <HealthTooltip content="How often you are billed. Monthly, Quarterly, and Yearly auto-fill Next renewal date until you edit it manually.">
                    <label htmlFor="ps-cycle" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Billing cycle *
                    </label>
                  </HealthTooltip>
                  <select
                    id="ps-cycle"
                    value={form.billingCycle}
                    onChange={(e) => handleBillingCycleChange(e.target.value as PaidBillingCycle)}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {PAID_BILLING_CYCLES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {form.billingCycle === "Custom" && (
                    <input
                      type="number"
                      min="1"
                      value={form.customCycleDays || 30}
                      onChange={(e) => setForm({ ...form, customCycleDays: Number(e.target.value) })}
                      placeholder="Days per cycle"
                      className="mt-1.5 w-full h-8 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                  )}
                </div>
                <div>
                  <HealthTooltip content="Active and Free trial count toward totals; Paused and Cancelled are excluded from totals">
                    <label htmlFor="ps-status" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Status
                    </label>
                  </HealthTooltip>
                  <select
                    id="ps-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as PaidServiceStatus })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {PAID_SERVICE_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
              </div>

              {/* Row 3: Dates (MM-DD-YYYY DateField) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <HealthTooltip content="Start date of the subscription (MM-DD-YYYY). Used to auto-fill Next renewal date if you haven't set one yet.">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Date initiated *
                    </label>
                  </HealthTooltip>
                  <DateField
                    aria-label="Date initiated"
                    value={form.dateInitiated}
                    onChange={(e) => handleDateInitiatedChange(e.target.value)}
                    className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <HealthTooltip content="Next scheduled billing/renewal date (MM-DD-YYYY). Auto-filled from Date initiated + Billing cycle unless you edit it manually.">
                    <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Next renewal date *
                    </label>
                  </HealthTooltip>
                  <DateField
                    aria-label="Next renewal date"
                    value={form.renewalDate}
                    onChange={(e) => handleRenewalDateChange(e.target.value)}
                    className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                {form.status === "Free trial" ? (
                  <div>
                    <HealthTooltip content="Date when the free trial ends (MM-DD-YYYY). Shows an amber 'Trial ending' badge within 7 days.">
                      <label className="inline-block text-[11px] font-semibold text-amber-300 mb-1 cursor-help">
                        Trial end date
                      </label>
                    </HealthTooltip>
                    <DateField
                      aria-label="Trial end date"
                      value={form.trialEndDate || ""}
                      onChange={(e) => setForm({ ...form, trialEndDate: e.target.value })}
                      className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-amber-500/40 text-xs text-white"
                    />
                  </div>
                ) : (
                  <div>
                    <HealthTooltip content="Remind me: shows an in-app amber badge and summary count this many days before the Next renewal date (does not send emails or push notifications).">
                      <label htmlFor="ps-remind" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                        Remind me (days before)
                      </label>
                    </HealthTooltip>
                    <input
                      id="ps-remind"
                      type="number"
                      min="0"
                      max="365"
                      value={form.remindDaysBefore}
                      onChange={(e) => setForm({ ...form, remindDaysBefore: Number(e.target.value) })}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                  </div>
                )}
              </div>

              {/* Row 4: Cancel-by quick options + Notice period + Auto-renew */}
              <div className="space-y-2 p-2.5 rounded-lg bg-white/[0.02] border border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <HealthTooltip content="Optional cancel-by deadline. Defaults to None. Relative options recalculate automatically if you change Next renewal date; Pick date stays fixed.">
                    <span className="text-[11px] font-semibold text-gray-300 cursor-help">
                      Cancel-by date (optional)
                    </span>
                  </HealthTooltip>
                  {formCancelMode !== "none" && formCancelMode !== "pick" && (
                    <span className="text-xs font-semibold text-amber-200">
                      {computedCancelByIso ? formatDate(computedCancelByIso) : "Set a renewal date first"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {CANCEL_BY_MODES.map((opt) => {
                    const active = formCancelMode === opt.id
                    return (
                      <HealthTooltip key={opt.id} content={opt.tip}>
                        <button
                          type="button"
                          onClick={() => handleCancelByModeChange(opt.id)}
                          aria-pressed={active}
                          className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                            active
                              ? "bg-amber-500/25 border-amber-400/60 text-amber-100"
                              : "bg-[#1e293b] border-white/10 text-gray-300 hover:bg-white/10"
                          }`}
                        >
                          {opt.label}
                        </button>
                      </HealthTooltip>
                    )
                  })}
                  {formCancelMode === "pick" && (
                    <div className="w-40">
                      <DateField
                        aria-label="Cancel-by date"
                        value={form.cancelByDate || ""}
                        onChange={(e) => setForm({ ...form, cancelByDate: e.target.value })}
                        className="h-7 px-2 rounded-md bg-[#1e293b] border border-amber-400/50 text-xs text-white"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 items-end">
                  <div>
                    <HealthTooltip content="Notice period: how many days before renewal the service requires you to cancel. Calculates a latest cancel date hint and 'days left to cancel' — it doesn't send a reminder by itself.">
                      <label htmlFor="ps-notice" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                        Notice period (days)
                      </label>
                    </HealthTooltip>
                    <input
                      id="ps-notice"
                      type="number"
                      min="0"
                      value={form.cancelNoticeDays ?? ""}
                      onChange={(e) => setForm({ ...form, cancelNoticeDays: e.target.value ? Number(e.target.value) : undefined })}
                      placeholder="e.g. 3"
                      className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                    />
                    {formCancelMode === "none" && form.cancelNoticeDays && form.cancelNoticeDays > 0 && (
                      <p className="text-[11px] text-amber-200/90 mt-1">
                        Latest cancel date: {noticeLatestCancelIso ? formatDate(noticeLatestCancelIso) : "Set a renewal date first"}
                      </p>
                    )}
                  </div>
                  <HealthTooltip content="When enabled, an overdue renewal shows a one-tap 'Mark renewed' button to roll Next renewal date forward by one cycle.">
                    <label className="h-9 px-2.5 rounded-lg bg-white/[0.03] border border-white/10 inline-flex items-center gap-2 text-xs text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.autoRenew}
                        onChange={(e) => setForm({ ...form, autoRenew: e.target.checked })}
                        className="rounded accent-emerald-500 cursor-pointer"
                      />
                      <span>Auto-renew enabled</span>
                    </label>
                  </HealthTooltip>
                </div>
              </div>

              {/* Account(s) used */}
              <div>
                <HealthTooltip content="Tick every account used for this paid service. Reuses your Journal and AG Tracker accounts; adding a custom name matches existing accounts case- and space-insensitively.">
                  <label className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                    Account(s) used
                  </label>
                </HealthTooltip>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {formAccountChips.map((acct) => {
                    const active = form.accounts.some((a) => normalizeAccountKey(normalizeRetroRickToken(a)) === normalizeAccountKey(acct))
                    return (
                      <button
                        key={acct}
                        type="button"
                        onClick={() => toggleFormAccount(acct)}
                        aria-pressed={active}
                        className={`px-2 py-1 rounded-md text-xs font-medium border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          active
                            ? "bg-blue-600/30 border-blue-400/60 text-blue-100"
                            : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/10"
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        <span>{acct}</span>
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customAcctInput}
                    onChange={(e) => setCustomAcctInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { e.preventDefault(); addCustomFormAccount() }
                    }}
                    placeholder="Custom… add another account"
                    aria-label="Add custom account"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                  <HealthTooltip content="Add custom account (selects existing account if it matches case- or space-insensitively)">
                    <button
                      type="button"
                      onClick={addCustomFormAccount}
                      className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                    >
                      + Add
                    </button>
                  </HealthTooltip>
                </div>
              </div>

              {/* Linked project(s) with Select all / Deselect all + Clear (never stores "ALL") */}
              {journalProjects.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <HealthTooltip content="Optional read-only links to your Journal project records (never modifies those records)">
                      <label className="inline-block text-[11px] font-semibold text-gray-300 cursor-help">
                        Linked project(s) {(form.linkedProjects || []).length > 0 ? `(${(form.linkedProjects || []).length})` : ""}
                      </label>
                    </HealthTooltip>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={projectSearch}
                        onChange={(e) => setProjectSearch(e.target.value)}
                        placeholder="Filter projects..."
                        aria-label="Filter linked projects"
                        className="h-6 w-32 sm:w-40 px-2 rounded bg-[#1e293b] border border-white/10 text-[11px] text-white placeholder-gray-500"
                      />
                      <HealthTooltip content="Ticks every project in this list. New projects added later aren't included automatically.">
                        <button
                          type="button"
                          onClick={handleToggleAllVisibleProjects}
                          className="h-6 px-2 rounded bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/50 text-[11px] font-semibold text-purple-100 cursor-pointer"
                        >
                          {allVisibleProjectsSelected ? "Deselect all" : "Select all"}
                        </button>
                      </HealthTooltip>
                      {(form.linkedProjects || []).length > 0 && (
                        <HealthTooltip content="Clear all ticked projects">
                          <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, linkedProjects: [] }))}
                            className="h-6 px-2 rounded bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-gray-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        </HealthTooltip>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 rounded-lg bg-black/25 border border-white/10">
                    {visibleJournalProjects.map((proj) => {
                      const active = (form.linkedProjects || []).some((p) => p.id === proj.id)
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => toggleFormProject(proj)}
                          aria-pressed={active}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border inline-flex items-center gap-1 cursor-pointer ${
                            active
                              ? "bg-purple-600/30 border-purple-400/60 text-purple-100"
                              : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/10"
                          }`}
                        >
                          {active && <Check className="h-2.5 w-2.5" />}
                          <span>{proj.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Payment label + URL + Billing email */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <HealthTooltip content="Short card/payment label only (e.g. 'Visa ending 1234'). Never enter full card numbers or passwords.">
                    <label htmlFor="ps-pay" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Payment method label
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-pay"
                    type="text"
                    value={form.paymentMethod || ""}
                    onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                    placeholder="e.g. Visa ending 1234"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                  <p className="text-[10px] text-amber-300/90 mt-0.5">
                    Never enter full card numbers or passwords
                  </p>
                </div>
                <div>
                  <HealthTooltip content="Direct link to the service's billing or cancellation page (must start with http:// or https://)">
                    <label htmlFor="ps-url" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Manage / cancel URL
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-url"
                    type="url"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    placeholder="https://..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <HealthTooltip content="Email address that receives invoices or renewal notices for this service">
                    <label htmlFor="ps-email" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Billing email
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-email"
                    type="email"
                    value={form.billingEmail || ""}
                    onChange={(e) => setForm({ ...form, billingEmail: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              {/* Usage limit + Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <HealthTooltip content="Seats, monthly credits, token quota, or storage allowance included in this plan">
                    <label htmlFor="ps-usage" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Usage limit / quota
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-usage"
                    type="text"
                    value={form.usageLimit || ""}
                    onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                    placeholder="e.g. 500 credits/mo, 2 seats, 8 GB"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <HealthTooltip content="Free-text notes about this subscription">
                    <label htmlFor="ps-notes" className="inline-block text-[11px] font-semibold text-gray-300 mb-1 cursor-help">
                      Notes
                    </label>
                  </HealthTooltip>
                  <input
                    id="ps-notes"
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Optional notes..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setEditingId(null); setFormError("") }}
                  className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search service, account, project, notes..."
                aria-label="Search paid services"
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#1e293b] border border-white/10 text-xs text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 px-2 rounded-lg bg-[#1e293b] border border-white/10 text-xs text-gray-200"
            >
              <option value="all">All Statuses</option>
              {PAID_SERVICE_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
            <select
              aria-label="Filter by service type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-8 px-2 rounded-lg bg-[#1e293b] border border-white/10 text-xs text-gray-200"
            >
              <option value="all">All Types</option>
              {allTypesInList.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {allAccountsInList.length > 0 && (
              <select
                aria-label="Filter by account"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="h-8 px-2 rounded-lg bg-[#1e293b] border border-white/10 text-xs text-gray-200"
              >
                <option value="all">All Accounts</option>
                {allAccountsInList.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            )}
          </div>

          {/* AG Tracker Context Filter Chip (one-tap clear) */}
          {aiOnlyChip && (
            <div className="flex flex-wrap items-center gap-2">
              <HealthTooltip content="Pre-applied when opened from AG Tracker (shows AI Agent, Platform, and AI Tool services). Tap × to view all services.">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-xs font-semibold">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span>AI Agents &amp; Platforms</span>
                  <button
                    type="button"
                    onClick={() => setAiOnlyChip(false)}
                    aria-label="Clear AI Agents and Platforms filter"
                    className="ml-0.5 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              </HealthTooltip>
              <span className="text-[11px] text-gray-400">
                Showing AI Agent, Platform &amp; AI Tool services — tap × to view all
              </span>
            </div>
          )}

          {/* List View */}
          {filteredServices.length === 0 ? (
            <div className="text-center py-10 px-4 rounded-xl border border-dashed border-white/15 text-gray-400 text-xs space-y-2">
              <CreditCard className="h-8 w-8 mx-auto opacity-30" />
              <p>
                {services.length === 0
                  ? "No paid accounts or services tracked yet. Click Add service to get started."
                  : aiOnlyChip
                    ? "No AI Agent / Platform / AI Tool services match. Tap × on the filter chip above to view all services."
                    : "No services match your current filter."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredServices.map((item) => {
                const daysLeft = daysBetweenLocalToday(item.renewalDate)
                const trialDaysLeft = item.status === "Free trial" ? daysBetweenLocalToday(item.trialEndDate) : null
                const cancelDaysLeft = getEffectiveCancelDaysLeft(item)
                const isActive = item.status === "Active" || item.status === "Free trial"
                const isOverdue = isActive && daysLeft !== null && daysLeft < 0
                const isRenewingSoon = isActive && daysLeft !== null && daysLeft >= 0 && daysLeft <= Math.max(7, item.remindDaysBefore ?? 7)
                const isTrialEnding = item.status === "Free trial" && trialDaysLeft !== null && trialDaysLeft <= 7
                const isInactive = item.status === "Cancelled" || item.status === "Paused"
                const moEquiv = getMonthlyEquiv(item)
                const yrEquiv = getYearlyEquiv(item)
                const displayAccounts = dedupeRenameAccountArray(item.accounts).next

                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 ${
                      isOverdue
                        ? "bg-red-950/20 border-red-500/40"
                        : isRenewingSoon || isTrialEnding
                          ? "bg-amber-950/15 border-amber-500/35"
                          : isInactive
                            ? "bg-white/[0.02] border-white/10 opacity-75"
                            : "bg-white/[0.03] border-white/10 hover:border-white/20"
                    }`}
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-white">{item.name}</span>
                        {item.plan && <span className="text-xs text-gray-300">({item.plan})</span>}
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold text-gray-200">
                          {item.type}
                        </span>
                        {isInactive && (
                          <HealthTooltip content="Paused or Cancelled services are excluded from Monthly and Yearly cost totals">
                            <span className="px-2 py-0.5 rounded-full bg-slate-600/35 border border-slate-400/40 text-[10px] font-bold text-slate-200">
                              {item.status}
                            </span>
                          </HealthTooltip>
                        )}
                        {isOverdue && (
                          <HealthTooltip content="Next renewal date has passed. Use Mark renewed if auto-renew charged, or edit the date.">
                            <span className="px-2 py-0.5 rounded-full bg-red-600/30 border border-red-400/60 text-[10px] font-bold text-red-200">
                              Overdue ({Math.abs(daysLeft!)}d ago)
                            </span>
                          </HealthTooltip>
                        )}
                        {isRenewingSoon && (
                          <HealthTooltip content={`In-app reminder badge (${item.remindDaysBefore ?? 7} days before renewal)`}>
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/55 text-[10px] font-bold text-amber-200">
                              {daysLeft === 0 ? "Renews today" : `Renewing in ${daysLeft}d`}
                            </span>
                          </HealthTooltip>
                        )}
                        {isTrialEnding && (
                          <HealthTooltip content="Free trial end date is within 7 days or past">
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/55 text-[10px] font-bold text-amber-100">
                              Trial ending ({trialDaysLeft! <= 0 ? "today/past" : `${trialDaysLeft}d`})
                            </span>
                          </HealthTooltip>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-300">
                        <span className="font-semibold text-emerald-300">
                          {formatMoney(item.cost, item.currency)} / {item.billingCycle}
                        </span>
                        {item.billingCycle !== "One-time" && (
                          <span className="text-[11px] text-gray-400">
                            ({formatMoney(moEquiv, item.currency)}/mo · {formatMoney(yrEquiv, item.currency)}/yr)
                          </span>
                        )}
                        {item.renewalDate && (
                          <span className="inline-flex items-center gap-1 text-gray-300">
                            <Calendar className="h-3 w-3 text-gray-400" />
                            Renews {formatDate(item.renewalDate)}
                            {daysLeft !== null && daysLeft > 7 && ` (${daysLeft}d)`}
                            {item.autoRenew ? " · Auto" : ""}
                          </span>
                        )}
                        {cancelDaysLeft !== null && isActive && (
                          <HealthTooltip content="Computed from your Cancel-by date or Renewal date minus Notice period (days)">
                            <span className="text-[11px] text-amber-300 cursor-help">
                              {cancelDaysLeft < 0 ? "Cancel deadline passed" : `${cancelDaysLeft}d left to cancel`}
                            </span>
                          </HealthTooltip>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-400">
                        {displayAccounts.length > 0 && (
                          <span className="text-blue-300">Accounts: {displayAccounts.join(", ")}</span>
                        )}
                        {(item.linkedProjects || []).length > 0 && (
                          <span className="text-purple-300">
                            Projects: {(item.linkedProjects || []).map((p) => p.name).join(", ")}
                          </span>
                        )}
                        {item.paymentMethod && <span>Pay: {item.paymentMethod}</span>}
                        {item.usageLimit && <span>Quota: {item.usageLimit}</span>}
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                          >
                            Manage <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      {item.notes && <p className="text-xs text-gray-400">{item.notes}</p>}
                      {(item.priceHistory || []).length > 0 && (
                        <div className="text-[10px] text-gray-500 inline-flex items-center gap-1 flex-wrap">
                          <History className="h-3 w-3" />
                          <span>
                            Prev price:{" "}
                            {(item.priceHistory || [])
                              .slice(-3)
                              .map((h) => `${formatMoney(h.cost, h.currency)} (${formatDate(h.date)})`)
                              .join(", ")}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0 self-end sm:self-start">
                      {isOverdue && item.autoRenew && item.billingCycle !== "One-time" && (
                        <HealthTooltip content="Advance Next renewal date by one billing cycle and log in renewal history">
                          <button
                            type="button"
                            onClick={() => handleMarkRenewed(item)}
                            className="h-8 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Mark renewed</span>
                          </button>
                        </HealthTooltip>
                      )}
                      <HealthTooltip content={`Edit ${item.name}`}>
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={`Edit ${item.name}`}
                          className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content={`Duplicate ${item.name}`}>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(item)}
                          aria-label={`Duplicate ${item.name}`}
                          className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </HealthTooltip>
                      <HealthTooltip content={`Delete ${item.name}`}>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          aria-label={`Delete ${item.name}`}
                          className="h-8 w-8 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </HealthTooltip>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
