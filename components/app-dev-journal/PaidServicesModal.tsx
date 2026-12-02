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
  dateInitiated: string // YYYY-MM-DD
  renewalDate: string // YYYY-MM-DD
  autoRenew: boolean
  trialEndDate?: string // YYYY-MM-DD
  cancelByDate?: string // YYYY-MM-DD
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

function daysBetweenToday(isoDate?: string): number | null {
  if (!isoDate) return null
  const clean = toIsoDate(isoDate)
  if (!clean) return null
  const today = new Date()
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const [y, m, d] = clean.split("-").map(Number)
  const targetUtc = Date.UTC(y, m - 1, d)
  return Math.round((targetUtc - todayUtc) / 86400000)
}

function advanceDateByCycle(isoDate: string, cycle: PaidBillingCycle, customDays?: number): string {
  const clean = toIsoDate(isoDate) || new Date().toISOString().slice(0, 10)
  const [y, m, d] = clean.split("-").map(Number)
  const dt = new Date(y, m - 1, d)
  if (cycle === "Monthly") dt.setMonth(dt.getMonth() + 1)
  else if (cycle === "Quarterly") dt.setMonth(dt.getMonth() + 3)
  else if (cycle === "Yearly") dt.setFullYear(dt.getFullYear() + 1)
  else if (cycle === "Custom" && (customDays || 0) > 0) dt.setDate(dt.getDate() + (customDays || 30))
  else return clean
  const ny = dt.getFullYear()
  const nm = String(dt.getMonth() + 1).padStart(2, "0")
  const nd = String(dt.getDate()).padStart(2, "0")
  return `${ny}-${nm}-${nd}`
}

function getEffectiveCancelDaysLeft(item: PaidServiceItem): number | null {
  if (item.cancelByDate) return daysBetweenToday(item.cancelByDate)
  if (item.renewalDate && typeof item.cancelNoticeDays === "number" && item.cancelNoticeDays > 0) {
    const renDays = daysBetweenToday(item.renewalDate)
    if (renDays !== null) return renDays - item.cancelNoticeDays
  }
  return null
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

/** Read-only suggestions gathered from Journal records/shared options + AG Tracker localStorage */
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
  const accountSet = new Set<string>([...defaultAccounts])
  const journalProjects: PaidLinkedProject[] = []

  if (typeof window !== "undefined") {
    // 1. Journal projects (read-only for Linked project(s))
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
    } catch {
      // ignore
    }

    // 2. Journal shared options (read-only)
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
          for (const a of added["Google Account"]) if (typeof a === "string" && a.trim()) accountSet.add(a.trim())
        }
      }
    } catch {
      // ignore
    }

    // 3. AG Tracker agents (read-only)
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
    } catch {
      // ignore
    }

    // 4. AG Tracker accounts (read-only)
    try {
      const rawTracker = localStorage.getItem("slh-ag-account-tracker-v1")
      if (rawTracker) {
        const parsed = JSON.parse(rawTracker)
        if (Array.isArray(parsed?.options?.customGoogleAccounts)) {
          for (const a of parsed.options.customGoogleAccounts) {
            if (typeof a === "string" && a.trim()) accountSet.add(a.trim())
          }
        }
        if (Array.isArray(parsed?.trackers)) {
          for (const tr of parsed.trackers) {
            if (Array.isArray(tr?.rows)) {
              for (const row of tr.rows) {
                if (typeof row?.label === "string" && row.label.trim()) accountSet.add(row.label.trim())
                if (Array.isArray(row?.lines)) {
                  for (const line of row.lines) {
                    if (typeof line?.googleAccount === "string" && line.googleAccount.trim()) {
                      accountSet.add(line.googleAccount.trim())
                    }
                  }
                }
              }
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    serviceNames: Array.from(serviceSet).sort((a, b) => a.localeCompare(b)),
    accountNames: Array.from(accountSet).sort((a, b) => a.localeCompare(b)),
    journalProjects,
  }
}

interface PaidServicesModalProps {
  isOpen: boolean
  onClose: () => void
  source: "journal" | "ag-tracker"
}

const makeEmptyForm = (): Omit<PaidServiceItem, "id" | "updatedAt"> => ({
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
  dateInitiated: new Date().toISOString().slice(0, 10),
  renewalDate: "",
  autoRenew: true,
  trialEndDate: "",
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
})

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

  // Add/Edit form state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<Omit<PaidServiceItem, "id" | "updatedAt">>(makeEmptyForm)
  const [customTypeText, setCustomTypeText] = useState("")
  const [costText, setCostText] = useState("")
  const [customAcctInput, setCustomAcctInput] = useState("")
  const [formError, setFormError] = useState("")
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const { serviceNames, accountNames, journalProjects } = useMemo(
    () => (isOpen ? collectReadOnlyContext() : { serviceNames: [], accountNames: [], journalProjects: [] }),
    [isOpen]
  )

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const showFormRef = useRef(showForm)
  showFormRef.current = showForm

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
    const s = new Set<string>()
    for (const item of services) for (const a of item.accounts) s.add(a)
    return Array.from(s).sort((a, b) => a.localeCompare(b))
  }, [services])

  // Sorted by next renewal date (soonest first)
  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase()
    return services
      .filter((s) => {
        if (aiOnlyChip && !AI_FILTER_TYPES.includes(s.type)) return false
        if (typeFilter !== "all" && s.type !== typeFilter) return false
        if (statusFilter !== "all" && s.status !== statusFilter) return false
        if (accountFilter !== "all" && !s.accounts.includes(accountFilter)) return false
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

  // Summary strip totals (identical across Journal and AG Tracker)
  const totals = useMemo(() => {
    const activeAll = services.filter((s) => s.status === "Active" || s.status === "Free trial")
    const monthly = activeAll.reduce((sum, s) => sum + getMonthlyEquiv(s), 0)
    const yearly = activeAll.reduce((sum, s) => sum + getYearlyEquiv(s), 0)
    const renewing30 = activeAll.filter((s) => {
      const d = daysBetweenToday(s.renewalDate)
      return d !== null && d >= 0 && d <= 30
    }).length
    const reminderAlerts = activeAll.filter((s) => {
      const d = daysBetweenToday(s.renewalDate)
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

  if (!isOpen || typeof document === "undefined") return null

  const openAddForm = () => {
    setEditingId(null)
    setForm(makeEmptyForm())
    setCustomTypeText("")
    setCostText("")
    setCustomAcctInput("")
    setFormError("")
    setShowForm(true)
  }

  const openEditForm = (item: PaidServiceItem) => {
    const isBuiltInType = (DEFAULT_PAID_SERVICE_TYPES as readonly string[]).includes(item.type)
    setEditingId(item.id)
    setForm({
      name: item.name,
      type: isBuiltInType ? item.type : "__custom__",
      accounts: [...item.accounts],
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
    setCustomTypeText(isBuiltInType ? "" : item.type)
    setCostText(String(item.cost))
    setCustomAcctInput("")
    setFormError("")
    setShowForm(true)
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
    const todayIso = new Date().toISOString().slice(0, 10)
    const updated: PaidServiceItem = {
      ...item,
      renewalDate: nextDate,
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
    if (form.cancelByDate && !toIsoDate(form.cancelByDate)) {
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
    const existing = editingId ? services.find((s) => s.id === editingId) : null

    // Lightweight price history when cost changes on edit
    let priceHistory = [...(form.priceHistory || [])]
    if (existing && existing.cost !== finalCost) {
      priceHistory = [
        ...priceHistory,
        {
          cost: existing.cost,
          currency: existing.currency || "USD",
          date: nowIso.slice(0, 10),
        },
      ].slice(-10)
    }

    const nextItem: PaidServiceItem = {
      id: editingId || `ps-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      type: finalType,
      accounts: Array.from(new Set(form.accounts.map((a) => a.trim()).filter(Boolean))),
      linkedProjects: form.linkedProjects || [],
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
      cancelByDate: toIsoDate(form.cancelByDate || ""),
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
    setForm((prev) => ({
      ...prev,
      accounts: prev.accounts.includes(acct)
        ? prev.accounts.filter((a) => a !== acct)
        : [...prev.accounts, acct],
    }))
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

  const addCustomFormAccount = () => {
    const clean = customAcctInput.trim()
    if (!clean) return
    if (!form.accounts.includes(clean)) {
      setForm((prev) => ({ ...prev, accounts: [...prev.accounts, clean] }))
    }
    setCustomAcctInput("")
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
    a.download = `Paid_Accounts_Services_${new Date().toISOString().slice(0, 10)}.csv`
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
    a.download = `Paid_Accounts_Services_${new Date().toISOString().slice(0, 10)}.json`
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
      // Merge without duplicates (by id or normalized name + accounts)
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
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Import paid services from JSON (merges without duplicates)"
              className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              title="Export visible services as CSV"
              className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              title="Export all services as JSON backup"
              className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">JSON</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              title="Print visible services"
              className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Print</span>
            </button>
            <button
              type="button"
              onClick={openAddForm}
              title="Add a new paid account or service"
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add service</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Paid Accounts and Services"
              title="Close"
              className="h-8 w-8 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-4 py-2.5 bg-[#0f172a] border-b border-white/10 shrink-0">
          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25" title="All active & trial services normalized to monthly cost">
            <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">Total Monthly</div>
            <div className="text-sm font-bold text-emerald-300">{formatMoney(totals.monthly)}/mo</div>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/25" title="All active & trial services normalized to yearly cost">
            <div className="text-[10px] uppercase tracking-wider text-blue-300/80">Total Yearly</div>
            <div className="text-sm font-bold text-blue-300">{formatMoney(totals.yearly)}/yr</div>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/10" title="Active and Free trial services out of total">
            <div className="text-[10px] uppercase tracking-wider text-gray-400">Active</div>
            <div className="text-sm font-bold text-white">
              {totals.activeCount} <span className="text-xs text-gray-400 font-normal">/ {totals.totalCount}</span>
            </div>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25" title="Active services renewing within the next 30 days">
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
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 min-h-0">
          {statusMessage && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200">
              <span>{statusMessage}</span>
              <button type="button" onClick={() => setStatusMessage("")} className="text-emerald-300 hover:text-white cursor-pointer">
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Name of the paid service or subscription">
                    Service name *
                  </label>
                  <input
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Category of service">
                    Type *
                  </label>
                  <select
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Plan or tier name (e.g. Pro, Plus, Team)">
                    Plan / tier
                  </label>
                  <input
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Non-negative amount billed per cycle">
                    Cost *
                  </label>
                  <input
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Currency</label>
                  <select
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className="w-full h-9 px-2 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  >
                    {CURRENCY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Billing cycle *</label>
                  <select
                    value={form.billingCycle}
                    onChange={(e) => setForm({ ...form, billingCycle: e.target.value as PaidBillingCycle })}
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Status</label>
                  <select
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Date initiated *</label>
                  <DateField
                    aria-label="Date initiated"
                    value={form.dateInitiated}
                    onChange={(e) => setForm({ ...form, dateInitiated: e.target.value })}
                    className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Next renewal date *</label>
                  <DateField
                    aria-label="Next renewal date"
                    value={form.renewalDate}
                    onChange={(e) => setForm({ ...form, renewalDate: e.target.value })}
                    className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                {form.status === "Free trial" ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-300 mb-1">Trial end date</label>
                    <DateField
                      aria-label="Trial end date"
                      value={form.trialEndDate || ""}
                      onChange={(e) => setForm({ ...form, trialEndDate: e.target.value })}
                      className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-amber-500/40 text-xs text-white"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Days before renewal to highlight an in-app reminder badge">
                      Remind me (days before)
                    </label>
                    <input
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

              {/* Row 4: Cancel-by date, notice days, auto-renew */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Optional deadline date to cancel before next charge">
                    Cancel-by date
                  </label>
                  <DateField
                    aria-label="Cancel-by date"
                    value={form.cancelByDate || ""}
                    onChange={(e) => setForm({ ...form, cancelByDate: e.target.value })}
                    className="h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Optional notice period in days before renewal">
                    Notice period (days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.cancelNoticeDays ?? ""}
                    onChange={(e) => setForm({ ...form, cancelNoticeDays: e.target.value ? Number(e.target.value) : undefined })}
                    placeholder="e.g. 3"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <label className="h-9 px-2.5 rounded-lg bg-white/[0.03] border border-white/10 inline-flex items-center gap-2 text-xs text-gray-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.autoRenew}
                    onChange={(e) => setForm({ ...form, autoRenew: e.target.checked })}
                    className="rounded accent-emerald-500 cursor-pointer"
                  />
                  <span>Auto-renew enabled</span>
                </label>
              </div>

              {/* Account(s) used */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Tick every account used for this paid service (reuses Journal & AG Tracker accounts)">
                  Account(s) used
                </label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {Array.from(new Set([...accountNames, ...form.accounts])).map((acct) => {
                    const active = form.accounts.includes(acct)
                    return (
                      <button
                        key={acct}
                        type="button"
                        onClick={() => toggleFormAccount(acct)}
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
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={addCustomFormAccount}
                    className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </div>

              {/* Linked project(s) (read-only reference to existing Journal records) */}
              {journalProjects.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1" title="Optional read-only link to Journal project records (never modifies those records)">
                    Linked project(s)
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 rounded-lg bg-black/25 border border-white/10">
                    {journalProjects.map((proj) => {
                      const active = (form.linkedProjects || []).some((p) => p.id === proj.id)
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => toggleFormProject(proj)}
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Payment method label</label>
                  <input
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Manage / cancel URL</label>
                  <input
                    type="url"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    placeholder="https://..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Billing email</label>
                  <input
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
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Usage limit / quota</label>
                  <input
                    type="text"
                    value={form.usageLimit || ""}
                    onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                    placeholder="e.g. 500 credits/mo, 2 seats, 8 GB"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#1e293b] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">Notes</label>
                  <input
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

          {/* Search & Filters (status, type, account) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search service, account, project, notes..."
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
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-xs font-semibold">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span>AI Agents &amp; Platforms</span>
                <button
                  type="button"
                  onClick={() => setAiOnlyChip(false)}
                  aria-label="Clear AI Agents and Platforms filter"
                  title="Clear filter to view all services"
                  className="ml-0.5 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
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
                const daysLeft = daysBetweenToday(item.renewalDate)
                const trialDaysLeft = item.status === "Free trial" ? daysBetweenToday(item.trialEndDate) : null
                const cancelDaysLeft = getEffectiveCancelDaysLeft(item)
                const isActive = item.status === "Active" || item.status === "Free trial"
                const isOverdue = isActive && daysLeft !== null && daysLeft < 0
                const isRenewingSoon = isActive && daysLeft !== null && daysLeft >= 0 && daysLeft <= Math.max(7, item.remindDaysBefore ?? 7)
                const isTrialEnding = item.status === "Free trial" && trialDaysLeft !== null && trialDaysLeft <= 7
                const isInactive = item.status === "Cancelled" || item.status === "Paused"
                const moEquiv = getMonthlyEquiv(item)
                const yrEquiv = getYearlyEquiv(item)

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
                          <span className="px-2 py-0.5 rounded-full bg-slate-600/35 border border-slate-400/40 text-[10px] font-bold text-slate-200">
                            {item.status}
                          </span>
                        )}
                        {isOverdue && (
                          <span className="px-2 py-0.5 rounded-full bg-red-600/30 border border-red-400/60 text-[10px] font-bold text-red-200">
                            Overdue ({Math.abs(daysLeft!)}d ago)
                          </span>
                        )}
                        {isRenewingSoon && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/55 text-[10px] font-bold text-amber-200">
                            {daysLeft === 0 ? "Renews today" : `Renewing in ${daysLeft}d`}
                          </span>
                        )}
                        {isTrialEnding && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/55 text-[10px] font-bold text-amber-100">
                            Trial ending ({trialDaysLeft! <= 0 ? "today/past" : `${trialDaysLeft}d`})
                          </span>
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
                          <span className="text-[11px] text-amber-300">
                            {cancelDaysLeft < 0 ? "Cancel deadline passed" : `${cancelDaysLeft}d left to cancel`}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-400">
                        {item.accounts.length > 0 && (
                          <span className="text-blue-300">Accounts: {item.accounts.join(", ")}</span>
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
                        <button
                          type="button"
                          onClick={() => handleMarkRenewed(item)}
                          title="Advance next renewal date by one billing cycle"
                          className="h-8 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Mark renewed</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        title={`Edit ${item.name}`}
                        aria-label={`Edit ${item.name}`}
                        className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 text-blue-300 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(item)}
                        title={`Duplicate ${item.name}`}
                        aria-label={`Duplicate ${item.name}`}
                        className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        title={`Delete ${item.name}`}
                        aria-label={`Delete ${item.name}`}
                        className="h-8 w-8 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
