"use client"

import { useState, useMemo, useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  CreditCard,
  Plus,
  Search,
  Calendar,
  Trash2,
  Pencil,
  Copy,
  X,
  Upload,
  Download,
  Printer,
  Sparkles,
  ArrowUpDown,
  ExternalLink,
  Ban,
  Link2,
} from "lucide-react"
import { toast } from "sonner"
import { CalendarShortcut } from "./calendar-shortcut"
import { MOCKED_SUBSCRIPTIONS } from "../lib/mock-data"
import MockDataBanner from "./ui/mock-data-banner"
import {
  PAID_SERVICES_EVENT,
  loadPaidServices,
  savePaidServices,
  type PaidServiceItem,
} from "./app-dev-journal/PaidServicesModal"
import { getActiveLocalItem, setActiveLocalItem } from "@/lib/user-storage"
import {
  computeSubscriptionCancelDays,
  formatCancelCountdown,
} from "@/lib/subscription-countdown"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/components/auth-provider"
import { useDemoMode } from "@/lib/demo-mode"

interface SubscriptionsProps {
  records: any[]
  setRecords?: (records: any[]) => void
  addItem: (item: any) => Promise<any>
  updateItem?: (id: string, item: any) => Promise<any>
  deleteItem?: (id: string, type?: string) => Promise<any>
  theme: string
  onOpenHelp?: (id?: string) => void
  mockSettings?: Record<string, boolean>
}

const BILLING_CYCLES = ["Monthly", "Yearly", "Quarterly", "Weekly", "One-time"] as const
const STATUS_OPTIONS = ["Active", "Trial", "Paused", "Cancelled"] as const
const CATEGORIES = [
  "AI Agents & Platforms",
  "Streaming",
  "Software",
  "Cloud Storage",
  "Gaming",
  "Music",
  "News",
  "Fitness",
  "Finance",
  "Utilities",
  "Other",
] as const

type SortOption = "renewal" | "price_desc" | "price_asc" | "name_az" | "name_za"

function getDaysUntil(dateStr?: string, cancelBeforeDays?: number): number | null {
  return computeSubscriptionCancelDays(dateStr, cancelBeforeDays)
}

function getTodayLocalISO(): string {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, "0")
  const dd = String(now.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

function normalizeExternalUrl(raw?: string): string | null {
  const trimmed = String(raw || "").trim()
  if (!trimmed) return null
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function formatUrlHost(url: string): string {
  try {
    const u = new URL(url)
    return u.hostname.replace(/^www\./i, "")
  } catch {
    return "Open link"
  }
}

function formatMMDDYYYY(dateStr?: string): string {
  if (!dateStr) return ""
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (isoMatch) {
    return `${isoMatch[2]}-${isoMatch[3]}-${isoMatch[1]}`
  }
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  const yyyy = d.getFullYear()
  return `${mm}-${dd}-${yyyy}`
}

function getMonthlyAndYearly(costRaw: any, cycleRaw?: string): { monthly: number; yearly: number } {
  const cost = parseFloat(String(costRaw || "0")) || 0
  const cycle = String(cycleRaw || "Monthly").toLowerCase()
  if (cycle === "yearly" || cycle === "annual") return { monthly: cost / 12, yearly: cost }
  if (cycle === "quarterly") return { monthly: cost / 3, yearly: cost * 4 }
  if (cycle === "weekly") return { monthly: cost * 4.333, yearly: cost * 52 }
  if (cycle === "one-time") return { monthly: 0, yearly: 0 }
  return { monthly: cost, yearly: cost * 12 }
}

export default function Subscriptions({
  records = [],
  addItem,
  updateItem,
  deleteItem,
  theme,
  mockSettings,
}: SubscriptionsProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const importInputRef = useRef<HTMLInputElement>(null)
  const handledAddParamRef = useRef<string | null>(null)
  const [returnToPage, setReturnToPage] = useState<string | null>(null)

  // Hydrate item_metadata for this user's Subscriptions rows on demand (useVault Tier 1 omits item_metadata)
  const [hydratedSubsById, setHydratedSubsById] = useState<Record<string, any>>({})
  const [subsHydrated, setSubsHydrated] = useState(false)

  useEffect(() => {
    let cancelled = false
    if (!user?.id) {
      setHydratedSubsById({})
      setSubsHydrated(false)
      return
    }
    ;(async () => {
      try {
        const { data, error } = await supabase
          .from("vault_items")
          .select("id, user_id, title, type, category, item_metadata, created_at, updated_at")
          .eq("user_id", user.id)
          .or("category.eq.Subscriptions,type.eq.subscription")
          .order("created_at", { ascending: false })
        if (!cancelled && !error && Array.isArray(data)) {
          const map: Record<string, any> = {}
          const slimCache: Array<Record<string, any>> = []
          for (const row of data) {
            map[row.id] = row
            const m = row.item_metadata || {}
            slimCache.push({
              id: row.id,
              title: row.title || "",
              renewal_date: m.renewal_date || m.renewalDate || m.nextBillingDate || m.dueDate || "",
              cancel_before_days: m.cancel_before_days ?? m.cancelBeforeDays ?? 0,
              status: m.status || "Active",
              cost: m.cost || "0",
              billing_cycle: m.billing_cycle || "Monthly",
            })
          }
          setHydratedSubsById(map)
          try {
            setActiveLocalItem("slh_subs_dashboard_cache_v1", JSON.stringify(slimCache))
          } catch {}
        }
      } catch (err) {
        console.error("[Subscriptions] Failed to load subscription details:", err)
      } finally {
        if (!cancelled) setSubsHydrated(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user?.id])

  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [cycleFilter, setCycleFilter] = useState<string>("all")
  const [sortBy, setSortBy] = useState<SortOption>("renewal")
  const [renewingOnly, setRenewingOnly] = useState(false)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<any>(null)
  const [cancelingItem, setCancelingItem] = useState<any>(null)
  const [quickCancelNote, setQuickCancelNote] = useState("")
  const [quickCancelDate, setQuickCancelDate] = useState("")
  const [formData, setFormData] = useState({
    name: "",
    plan: "",
    cost: "",
    cycle: "Monthly",
    status: "Active",
    date: "",
    category: "Software",
    account: "",
    paymentMethod: "",
    paymentMethodId: "",
    autoRenew: true,
    serviceUrl: "",
    canceledAt: "",
    cancelNote: "",
    notes: "",
  })

  const syncDashboardSubsCache = (rowsMap: Record<string, any>) => {
    try {
      const slimCache = Object.values(rowsMap).map((row: any) => {
        const m = row?.item_metadata || {}
        return {
          id: row.id,
          title: row.title || "",
          renewal_date: m.renewal_date || m.renewalDate || m.nextBillingDate || m.dueDate || "",
          cancel_before_days: m.cancel_before_days ?? m.cancelBeforeDays ?? 0,
          status: m.status || "Active",
          cost: m.cost || "0",
          billing_cycle: m.billing_cycle || "Monthly",
        }
      })
      setActiveLocalItem("slh_subs_dashboard_cache_v1", JSON.stringify(slimCache))
    } catch {}
  }

  // Per-user, cross-device demo mode state
  const { check: checkDemoMode, dismiss: dismissDemoMode } = useDemoMode(user?.id)
  const [paidServicesLocal, setPaidServicesLocal] = useState<PaidServiceItem[]>([])
  const syncedPaidIdsRef = useRef<Set<string>>(new Set())

  // Read user-scoped Paid Accounts & Services (from AG Tracker & App Dev Journal) and listen for changes
  useEffect(() => {
    const loadPaid = () => {
      try {
        setPaidServicesLocal(loadPaidServices())
      } catch {
        setPaidServicesLocal([])
      }
    }
    loadPaid()
    window.addEventListener(PAID_SERVICES_EVENT, loadPaid)
    window.addEventListener("storage", loadPaid)
    return () => {
      window.removeEventListener(PAID_SERVICES_EVENT, loadPaid)
      window.removeEventListener("storage", loadPaid)
    }
  }, [])

  // Merge Tier-1 records with on-demand hydrated Subscription rows (so item_metadata is always present)
  const mergedRealSubscriptions = useMemo(() => {
    const byId = new Map<string, any>()
    for (const row of Object.values(hydratedSubsById)) {
      byId.set(row.id, row)
    }
    for (const r of records) {
      if (r.category === "Subscriptions" || r.type === "subscription") {
        const hydrated = byId.get(r.id)
        byId.set(r.id, {
          ...hydrated,
          ...r,
          item_metadata:
            r.item_metadata && Object.keys(r.item_metadata).length > 0
              ? r.item_metadata
              : hydrated?.item_metadata || {},
        })
      }
    }
    // Remove rows that were deleted from records once records has loaded
    if (records.length > 0) {
      const recordIds = new Set(records.map((r) => r.id))
      for (const id of Array.from(byId.keys())) {
        if (!recordIds.has(id) && !hydratedSubsById[id]?._justCreated) {
          byId.delete(id)
        }
      }
    }
    return Array.from(byId.values())
  }, [records, hydratedSubsById])

  // Automatically sync Paid Accounts & Services into Vault Subscriptions (idempotent, updates linked rows, zero duplicates)
  useEffect(() => {
    if (!subsHydrated || !user?.id || !paidServicesLocal.length || !addItem) return

    const existingSubs = mergedRealSubscriptions
    const byPaidId = new Map<string, any>()
    const byName = new Map<string, any>()
    for (const r of existingSubs) {
      const pid = r.item_metadata?.paid_service_id
      if (pid && !byPaidId.has(pid)) byPaidId.set(pid, r)
      const nm = String(r.title || r.name || "").trim().toLowerCase()
      if (nm && !byName.has(nm)) byName.set(nm, r)
    }

    const buildPayload = (ps: PaidServiceItem) => {
      const normalizedStatus =
        ps.status === "Free trial" ? "Trial" : (ps.status || "Active")
      const normalizedCategory =
        ps.type === "AI Agent" || ps.type === "Platform" || ps.type === "AI Tool"
          ? "AI Agents & Platforms"
          : ps.type || "Software"
      const projectsText =
        Array.isArray(ps.linkedProjects) && ps.linkedProjects.length > 0
          ? `Projects: ${ps.linkedProjects.map((p) => p.name).join(", ")}`
          : ""
      const combinedNotes = [projectsText, ps.notes || ""].filter(Boolean).join(" • ")
      return {
        title: ps.name,
        type: "subscription",
        category: "Subscriptions",
        item_metadata: {
          paid_service_id: ps.id,
          source: "AG Tracker / Paid Services",
          plan: ps.plan || "",
          cost: String(ps.cost ?? 0),
          billing_cycle: ps.billingCycle === "Custom" ? "Monthly" : (ps.billingCycle || "Monthly"),
          status: normalizedStatus,
          renewal_date: ps.renewalDate || "",
          sub_category: normalizedCategory,
          account: Array.isArray(ps.accounts) ? ps.accounts.join(", ") : "",
          payment_method: ps.paymentMethod || "",
          auto_renew: ps.autoRenew !== false,
          notes: combinedNotes,
        },
      }
    }

    ;(async () => {
      let imported = 0
      for (const ps of paidServicesLocal) {
        if (!ps?.id || !ps?.name) continue
        const payload = buildPayload(ps)
        const existing = byPaidId.get(ps.id) || byName.get(ps.name.trim().toLowerCase())

        if (existing) {
          // Update linked subscription if any Paid Services field changed
          const em = existing.item_metadata || {}
          const pm = payload.item_metadata
          const changed =
            existing.title !== payload.title ||
            em.paid_service_id !== pm.paid_service_id ||
            String(em.cost ?? "") !== String(pm.cost) ||
            String(em.plan ?? "") !== String(pm.plan) ||
            String(em.billing_cycle ?? "") !== String(pm.billing_cycle) ||
            String(em.status ?? "") !== String(pm.status) ||
            String(em.renewal_date ?? "") !== String(pm.renewal_date) ||
            String(em.sub_category ?? "") !== String(pm.sub_category) ||
            String(em.account ?? "") !== String(pm.account) ||
            String(em.payment_method ?? "") !== String(pm.payment_method) ||
            Boolean(em.auto_renew !== false) !== Boolean(pm.auto_renew) ||
            String(em.notes ?? "") !== String(pm.notes)

          if (changed && updateItem && !syncedPaidIdsRef.current.has(`upd:${ps.id}:${JSON.stringify(pm)}`)) {
            syncedPaidIdsRef.current.add(`upd:${ps.id}:${JSON.stringify(pm)}`)
            try {
              await updateItem(existing.id, {
                ...existing,
                title: payload.title,
                category: "Subscriptions",
                item_metadata: { ...em, ...pm },
              })
              setHydratedSubsById((prev) => ({
                ...prev,
                [existing.id]: {
                  ...existing,
                  title: payload.title,
                  item_metadata: { ...em, ...pm },
                },
              }))
            } catch (err) {
              console.error("[Subscriptions] Failed to update linked paid service:", ps.name, err)
            }
          }
          continue
        }

        if (syncedPaidIdsRef.current.has(`add:${ps.id}`)) continue
        syncedPaidIdsRef.current.add(`add:${ps.id}`)
        try {
          const created = await addItem(payload)
          if (created?.id) {
            setHydratedSubsById((prev) => ({
              ...prev,
              [created.id]: { ...created, ...payload, _justCreated: true },
            }))
          }
          imported++
        } catch (err) {
          syncedPaidIdsRef.current.delete(`add:${ps.id}`)
          console.error("[Subscriptions] Failed to auto-sync paid service:", ps.name, err)
        }
      }
      if (imported > 0) {
        toast.success(`Synced ${imported} paid service${imported === 1 ? "" : "s"} from AG Tracker / Journal`)
      }
    })()
  }, [subsHydrated, user?.id, paidServicesLocal, mergedRealSubscriptions, addItem, updateItem])

  const realSubsCount = mergedRealSubscriptions.length + paidServicesLocal.length
  const { showDemo: showMockData, isForced: isForcedMock } = checkDemoMode(
    "type-subscriptions",
    realSubsCount
  )

  // Deep-link params: ?category=, ?add=1, ?returnTo=<page>, ?name=, ?account=, ?notes=
  useEffect(() => {
    const cat = searchParams?.get("category")
    const addFlag = searchParams?.get("add")
    const ret = searchParams?.get("returnTo")
    const preName = searchParams?.get("name") || ""
    const preAccount = searchParams?.get("account") || ""
    const preNotes = searchParams?.get("notes") || ""
    const prePay = searchParams?.get("paymentMethod") || ""

    if (cat) setCategoryFilter(cat)
    if (ret) setReturnToPage(ret)

    const key = `${addFlag || ""}|${ret || ""}|${preName}|${cat || ""}`
    if (addFlag === "1" && handledAddParamRef.current !== key) {
      handledAddParamRef.current = key
      setFormData({
        name: preName,
        plan: "",
        cost: "",
        cycle: "Monthly",
        status: "Active",
        date: "",
        category: cat || "Software",
        account: preAccount,
        paymentMethod: prePay,
        paymentMethodId: "",
        autoRenew: true,
        serviceUrl: searchParams?.get("url") || "",
        canceledAt: "",
        cancelNote: "",
        notes: preNotes,
      })
      setEditingItem(null)
      setIsModalOpen(true)
    }
  }, [searchParams])

  const returnToCallerIfNeeded = () => {
    if (!returnToPage) return
    const target = returnToPage
    setReturnToPage(null)
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back()
    } else {
      router.push(`/?page=${encodeURIComponent(target)}`, { scroll: false })
    }
  }

  const handleClearMockData = () => {
    dismissDemoMode("type-subscriptions")
    toast.success("Demo data hidden. You can re-enable it anytime in Settings → Show demo data.")
  }

  const paymentCards = useMemo(
    () => records.filter((r) => r.type === "financial-card"),
    [records]
  )

  // All subscription records
  const allSubscriptions = useMemo(() => {
    if (showMockData) {
      return MOCKED_SUBSCRIPTIONS.filter((r) => r.category === "Subscriptions" || r.type === "subscription")
    }
    return mergedRealSubscriptions
  }, [mergedRealSubscriptions, showMockData])

  // Dynamic categories list combining defaults + user categories
  const availableCategories = useMemo(() => {
    const set = new Set<string>(CATEGORIES)
    allSubscriptions.forEach((s) => {
      const c = s.item_metadata?.sub_category
      if (c && typeof c === "string") set.add(c)
    })
    return Array.from(set)
  }, [allSubscriptions])

  // KPI Metrics (computed across all subscriptions, active-aware)
  const kpis = useMemo(() => {
    let totalMonthly = 0
    let totalYearly = 0
    let activeCount = 0
    let renewingSoon = 0

    for (const sub of allSubscriptions) {
      const status = String(sub.item_metadata?.status || "Active")
      const isActive = status !== "Cancelled" && status !== "Paused"
      if (isActive) {
        activeCount++
        const { monthly, yearly } = getMonthlyAndYearly(
          sub.item_metadata?.cost,
          sub.item_metadata?.billing_cycle
        )
        totalMonthly += monthly
        totalYearly += yearly
        const days = getDaysUntil(sub.item_metadata?.renewal_date)
        if (days !== null && days >= 0 && days <= 30) {
          renewingSoon++
        }
      }
    }

    return {
      totalMonthly,
      totalYearly,
      activeCount,
      totalCount: allSubscriptions.length,
      renewingSoon,
    }
  }, [allSubscriptions])

  // Filtered & sorted subscriptions
  const filteredSubscriptions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return allSubscriptions
      .filter((sub) => {
        const meta = sub.item_metadata || {}
        const status = String(meta.status || "Active")
        const cat = String(meta.sub_category || "Other")
        const cycle = String(meta.billing_cycle || "Monthly")
        const days = getDaysUntil(meta.renewal_date)

        if (renewingOnly && (days === null || days < 0 || days > 30)) return false
        if (statusFilter !== "all" && status.toLowerCase() !== statusFilter.toLowerCase()) return false
        if (categoryFilter !== "all" && cat.toLowerCase() !== categoryFilter.toLowerCase()) return false
        if (cycleFilter !== "all" && cycle.toLowerCase() !== cycleFilter.toLowerCase()) return false

        if (q) {
          const hay = [
            sub.title || sub.name || "",
            meta.plan || "",
            cat,
            meta.account || "",
            meta.payment_method || "",
            meta.service_url || "",
            meta.cancel_note || "",
            meta.notes || "",
          ]
            .join(" ")
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        const ma = a.item_metadata || {}
        const mb = b.item_metadata || {}
        if (sortBy === "name_az") return String(a.title || "").localeCompare(String(b.title || ""))
        if (sortBy === "name_za") return String(b.title || "").localeCompare(String(a.title || ""))
        if (sortBy === "price_desc") {
          return getMonthlyAndYearly(mb.cost, mb.billing_cycle).monthly - getMonthlyAndYearly(ma.cost, ma.billing_cycle).monthly
        }
        if (sortBy === "price_asc") {
          return getMonthlyAndYearly(ma.cost, ma.billing_cycle).monthly - getMonthlyAndYearly(mb.cost, mb.billing_cycle).monthly
        }
        // Default: next renewal soonest first
        const da = getDaysUntil(ma.renewal_date)
        const db = getDaysUntil(mb.renewal_date)
        return (da ?? 99999) - (db ?? 99999)
      })
  }, [allSubscriptions, searchTerm, statusFilter, categoryFilter, cycleFilter, sortBy, renewingOnly])

  const openAdd = () => {
    setFormData({
      name: "",
      plan: "",
      cost: "",
      cycle: "Monthly",
      status: "Active",
      date: "",
      category: categoryFilter !== "all" ? categoryFilter : "Software",
      account: "",
      paymentMethod: "",
      paymentMethodId: "",
      autoRenew: true,
      serviceUrl: "",
      canceledAt: "",
      cancelNote: "",
      notes: "",
    })
    setEditingItem(null)
    setIsModalOpen(true)
  }

  const openEdit = (sub: any) => {
    const meta = sub.item_metadata || {}
    setFormData({
      name: sub.title || sub.name || "",
      plan: meta.plan || "",
      cost: String(meta.cost ?? ""),
      cycle: meta.billing_cycle || "Monthly",
      status: meta.status || "Active",
      date: meta.renewal_date || "",
      category: meta.sub_category || "Other",
      account: meta.account || "",
      paymentMethod: meta.payment_method || "",
      paymentMethodId: meta.paymentMethodId || "",
      autoRenew: meta.auto_renew !== false,
      serviceUrl: meta.service_url || "",
      canceledAt: meta.canceled_at || "",
      cancelNote: meta.cancel_note || "",
      notes: meta.notes || "",
    })
    setEditingItem(sub)
    setIsModalOpen(true)
  }

  const openQuickCancel = (sub: any) => {
    const meta = sub.item_metadata || {}
    setCancelingItem(sub)
    setQuickCancelDate(meta.canceled_at || getTodayLocalISO())
    setQuickCancelNote(meta.cancel_note || "")
  }

  const handleConfirmQuickCancel = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cancelingItem || !updateItem) return
    const meta = cancelingItem.item_metadata || {}
    const payload = {
      title: cancelingItem.title || cancelingItem.name || "Untitled",
      type: "subscription",
      category: "Subscriptions",
      item_metadata: {
        ...meta,
        status: "Cancelled",
        auto_renew: false,
        canceled_at: quickCancelDate || getTodayLocalISO(),
        cancel_note: quickCancelNote.trim(),
      },
    }
    await updateItem(cancelingItem.id, payload)
    setHydratedSubsById((prev) => {
      const next = {
        ...prev,
        [cancelingItem.id]: { ...cancelingItem, ...payload },
      }
      syncDashboardSubsCache(next)
      return next
    })
    setCancelingItem(null)
    setQuickCancelNote("")
    toast.success("Subscription marked as canceled")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name.trim()) {
      toast.error("Please enter a service name")
      return
    }
    const isCancelled = formData.status === "Cancelled"
    const payload = {
      title: formData.name.trim(),
      type: "subscription",
      category: "Subscriptions",
      item_metadata: {
        ...(editingItem?.item_metadata || {}),
        plan: formData.plan.trim(),
        cost: formData.cost,
        billing_cycle: formData.cycle,
        status: formData.status,
        renewal_date: formData.date,
        sub_category: formData.category,
        account: formData.account.trim(),
        payment_method: formData.paymentMethod.trim(),
        paymentMethodId: formData.paymentMethodId,
        auto_renew: isCancelled ? false : formData.autoRenew,
        service_url: formData.serviceUrl.trim(),
        canceled_at: isCancelled ? formData.canceledAt || getTodayLocalISO() : "",
        cancel_note: isCancelled ? formData.cancelNote.trim() : formData.cancelNote.trim(),
        notes: formData.notes.trim(),
      },
    }

    if (editingItem && updateItem) {
      await updateItem(editingItem.id, payload)
      setHydratedSubsById((prev) => {
        const next = {
          ...prev,
          [editingItem.id]: { ...editingItem, ...payload },
        }
        syncDashboardSubsCache(next)
        return next
      })
      toast.success("Subscription updated")
    } else {
      const created = await addItem(payload)
      if (created?.id) {
        setHydratedSubsById((prev) => {
          const next = {
            ...prev,
            [created.id]: { ...created, ...payload, _justCreated: true },
          }
          syncDashboardSubsCache(next)
          return next
        })
      }
      toast.success("Subscription added")
    }
    setIsModalOpen(false)
    returnToCallerIfNeeded()
  }

  const handleDuplicate = async (sub: any) => {
    const meta = sub.item_metadata || {}
    const { paid_service_id: _dropPaidId, ...restMeta } = meta
    const payload = {
      title: `${sub.title || sub.name || "Subscription"} (Copy)`,
      type: "subscription",
      category: "Subscriptions",
      item_metadata: { ...restMeta },
    }
    const created = await addItem(payload)
    if (created?.id) {
      setHydratedSubsById((prev) => ({
        ...prev,
        [created.id]: { ...created, ...payload, _justCreated: true },
      }))
    }
    toast.success("Subscription duplicated")
  }

  const handleDelete = async (sub: any) => {
    if (!deleteItem) return
    if (!window.confirm(`Delete "${sub.title || sub.name}" from Subscriptions?`)) return
    await deleteItem(sub.id)
    setHydratedSubsById((prev) => {
      const next = { ...prev }
      delete next[sub.id]
      syncDashboardSubsCache(next)
      return next
    })
    // Also remove from user-scoped journal-paid-services if it was synced from there so it won't re-import
    const paidId = sub.item_metadata?.paid_service_id
    if (paidId && typeof window !== "undefined") {
      try {
        const current = loadPaidServices()
        const next = current.filter((p) => p?.id !== paidId)
        savePaidServices(next)
      } catch {}
    }
    toast.success("Subscription deleted")
  }

  // Export CSV
  const handleExportCSV = () => {
    const headers = ["Name", "Plan", "Category", "Status", "Cost", "Cycle", "Monthly", "Yearly", "Renewal Date", "Auto Renew", "Account", "Payment Method", "Service URL", "Canceled Date", "Cancellation Note", "Notes"]
    const rows = filteredSubscriptions.map((s) => {
      const m = s.item_metadata || {}
      const { monthly, yearly } = getMonthlyAndYearly(m.cost, m.billing_cycle)
      return [
        s.title || s.name || "",
        m.plan || "",
        m.sub_category || "Other",
        m.status || "Active",
        m.cost || "0",
        m.billing_cycle || "Monthly",
        monthly.toFixed(2),
        yearly.toFixed(2),
        m.renewal_date || "",
        m.auto_renew !== false ? "Auto" : "Manual",
        m.account || "",
        m.payment_method || "",
        m.service_url || "",
        m.canceled_at || "",
        m.cancel_note || "",
        m.notes || "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    })
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `subscriptions-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Exported CSV")
  }

  // Export JSON
  const handleExportJSON = () => {
    const payload = filteredSubscriptions.map((s) => ({
      name: s.title || s.name || "",
      ...(s.item_metadata || {}),
    }))
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `subscriptions-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Exported JSON")
  }

  // Import JSON
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.services) ? parsed.services : []
      if (list.length === 0) {
        toast.error("No subscription items found in JSON file")
        return
      }
      let added = 0
      for (const item of list) {
        const name = item.name || item.title
        if (!name) continue
        await addItem({
          title: String(name),
          type: "subscription",
          category: "Subscriptions",
          item_metadata: {
            plan: item.plan || "",
            cost: String(item.cost ?? item.price ?? "0"),
            billing_cycle: item.billing_cycle || item.cycle || item.billingCycle || "Monthly",
            status: item.status || "Active",
            renewal_date: item.renewal_date || item.renewalDate || "",
            sub_category: item.sub_category || item.category || item.type || "Other",
            account: item.account || (Array.isArray(item.accounts) ? item.accounts.join(", ") : ""),
            payment_method: item.payment_method || item.paymentMethod || "",
            auto_renew: item.auto_renew !== false && item.autoRenew !== false,
            notes: item.notes || "",
          },
        })
        added++
      }
      toast.success(`Imported ${added} subscription${added === 1 ? "" : "s"}`)
    } catch {
      toast.error("Could not parse JSON file")
    } finally {
      e.target.value = ""
    }
  }

  // Print clean summary
  const handlePrint = () => {
    const win = window.open("", "_blank", "width=900,height=700")
    if (!win) return
    const rowsHtml = filteredSubscriptions
      .map((s) => {
        const m = s.item_metadata || {}
        const { monthly, yearly } = getMonthlyAndYearly(m.cost, m.billing_cycle)
        return `<tr>
          <td><strong>${String(s.title || s.name || "")}</strong>${m.plan ? ` (${m.plan})` : ""}</td>
          <td>${m.sub_category || "Other"}</td>
          <td>${m.status || "Active"}</td>
          <td>$${(parseFloat(m.cost || "0") || 0).toFixed(2)} / ${m.billing_cycle || "Monthly"}</td>
          <td>$${monthly.toFixed(2)}/mo · $${yearly.toFixed(2)}/yr</td>
          <td>${formatMMDDYYYY(m.renewal_date) || "—"}</td>
        </tr>`
      })
      .join("")
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Subscriptions</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ddd;padding:8px;text-align:left;font-size:12px}th{background:#f4f4f5}</style>
      </head><body><h2>Subscriptions</h2>
      <p>Total Monthly: <strong>$${kpis.totalMonthly.toFixed(2)}/mo</strong> | Total Yearly: <strong>$${kpis.totalYearly.toFixed(2)}/yr</strong> | Active: <strong>${kpis.activeCount}/${kpis.totalCount}</strong></p>
      <table><thead><tr><th>Service</th><th>Category</th><th>Status</th><th>Price</th><th>Normalized</th><th>Renews</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`)
    win.document.close()
    win.focus()
    win.print()
  }

  const activeFilterPills: Array<{ label: string; onClear: () => void }> = []
  if (categoryFilter !== "all") activeFilterPills.push({ label: categoryFilter, onClear: () => setCategoryFilter("all") })
  if (statusFilter !== "all") activeFilterPills.push({ label: `Status: ${statusFilter}`, onClear: () => setStatusFilter("all") })
  if (cycleFilter !== "all") activeFilterPills.push({ label: `Cycle: ${cycleFilter}`, onClear: () => setCycleFilter("all") })
  if (renewingOnly) activeFilterPills.push({ label: "Renewing ≤30d", onClear: () => setRenewingOnly(false) })

  return (
    <div className="min-h-full pb-20 max-w-6xl mx-auto">
      {showMockData && (
        <div className="mb-3">
          <MockDataBanner
            theme={theme}
            onClear={handleClearMockData}
            isForced={isForcedMock}
            pageName="Subscriptions"
          />
        </div>
      )}

      {/* Main Dark Navy Container matching Paid Accounts & Services */}
      <div className="rounded-2xl bg-[#0d111a] border border-slate-800/90 p-4 sm:p-6 space-y-4 shadow-2xl text-white">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <CreditCard className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-white tracking-tight truncate">
                Subscriptions &amp; Paid Services
              </h1>
              <p className="text-xs text-slate-400 truncate">
                Manage recurring subscriptions, renewals &amp; paid accounts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Upload className="h-3.5 w-3.5 text-slate-400" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportJSON}
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="h-3.5 w-3.5 text-slate-400" />
              <span>Print</span>
            </button>
            <CalendarShortcut section="subscriptions" fromLabel="Subscriptions" />
            <button
              type="button"
              onClick={openAdd}
              className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black text-slate-950 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Add service</span>
            </button>
          </div>
        </div>

        {/* 4 KPI Summary Cards (exact Paid Accounts & Services style) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-500/30">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
              Total Monthly
            </div>
            <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-0.5">
              ${kpis.totalMonthly.toFixed(2)}/mo
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-950/35 border border-blue-500/30">
            <div className="text-[10px] font-black uppercase tracking-wider text-blue-400">
              Total Yearly
            </div>
            <div className="text-xl sm:text-2xl font-black text-blue-400 mt-0.5">
              ${kpis.totalYearly.toFixed(2)}/yr
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setRenewingOnly(false)
              setStatusFilter(statusFilter === "Active" ? "all" : "Active")
            }}
            className={`p-3.5 rounded-xl bg-slate-900/75 border text-left cursor-pointer transition-colors ${
              statusFilter === "Active" ? "border-cyan-400/60" : "border-slate-800 hover:border-slate-700"
            }`}
          >
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Active
            </div>
            <div className="text-xl sm:text-2xl font-black text-white mt-0.5">
              {kpis.activeCount} <span className="text-sm font-semibold text-slate-500">/ {kpis.totalCount}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setRenewingOnly((v) => !v)}
            className={`p-3.5 rounded-xl bg-amber-950/25 border text-left cursor-pointer transition-colors ${
              renewingOnly ? "border-amber-400 ring-1 ring-amber-400/40" : "border-amber-500/35 hover:border-amber-400/60"
            }`}
          >
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-400">
              Renewing ≤30D
            </div>
            <div className="text-xl sm:text-2xl font-black text-amber-300 mt-0.5">
              {kpis.renewingSoon}
            </div>
          </button>
        </div>

        {/* Search + Status + Category + Cycle + Sort Toolbar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search service, account, category, notes..."
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#131926] border border-slate-700/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/60"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#131926] border border-slate-700/80 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#131926] border border-slate-700/80 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              aria-label="Filter by billing cycle"
              value={cycleFilter}
              onChange={(e) => setCycleFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#131926] border border-slate-700/80 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <option value="all">All Cycles</option>
              {BILLING_CYCLES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 h-10 px-2.5 rounded-xl bg-[#131926] border border-slate-700/80">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <select
                aria-label="Sort subscriptions"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="renewal" className="bg-slate-950">Sort: Next Renewal</option>
                <option value="price_desc" className="bg-slate-950">Sort: Price High → Low</option>
                <option value="price_asc" className="bg-slate-950">Sort: Price Low → High</option>
                <option value="name_az" className="bg-slate-950">Sort: Name A–Z</option>
                <option value="name_za" className="bg-slate-950">Sort: Name Z–A</option>
              </select>
            </div>
          </div>
        </div>

        {/* Active Filter Pills (matching screenshot pill strip) */}
        {activeFilterPills.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            {activeFilterPills.map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={pill.onClear}
                className="px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-indigo-500/30 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                <span>{pill.label}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            <span className="text-xs text-slate-400">
              Showing {filteredSubscriptions.length} of {allSubscriptions.length} — tap × to view all
            </span>
          </div>
        )}

        {/* Service List Rows (exact Paid Accounts & Services row layout) */}
        <div className="space-y-2.5">
          {filteredSubscriptions.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#131926]/60 border border-dashed border-slate-800 text-center space-y-2">
              <CreditCard className="h-8 w-8 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">No subscriptions match your filters.</p>
              <button
                type="button"
                onClick={openAdd}
                className="mt-1 h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black text-slate-950 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Add your first service
              </button>
            </div>
          ) : (
            filteredSubscriptions.map((sub) => {
              const meta = sub.item_metadata || {}
              const costNum = parseFloat(String(meta.cost || "0")) || 0
              const cycle = meta.billing_cycle || "Monthly"
              const { monthly, yearly } = getMonthlyAndYearly(costNum, cycle)
              const days = getDaysUntil(meta.renewal_date, meta.cancel_before_days ?? meta.cancelBeforeDays)
              const highlightId = searchParams?.get("highlight")
              const isHighlighted = Boolean(highlightId && (sub.id === highlightId || sub.title === highlightId))
              const status = String(meta.status || "Active")
              const isCancelled = status === "Cancelled"
              const autoRenew = meta.auto_renew !== false
              const safeServiceUrl = normalizeExternalUrl(meta.service_url)
              const linkedCard = paymentCards.find((c) => c.id === meta.paymentMethodId)
              const payDisplay = meta.payment_method || linkedCard?.title || ""

              return (
                <div
                  key={sub.id}
                  className={`p-4 rounded-xl bg-[#131926] hover:bg-[#171f2e] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isHighlighted
                      ? "border-amber-400/80 ring-2 ring-amber-400/40"
                      : isCancelled
                        ? "border-rose-500/35"
                        : "border-slate-800/90"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* Row 1: Title + Plan + Category badge + Status badge + Direct Service Link */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-sm sm:text-base font-black ${isCancelled ? "text-slate-300 line-through decoration-rose-400/70" : "text-white"}`}>
                        {sub.title || sub.name || "Untitled"}
                      </span>
                      {meta.plan && (
                        <span className="text-xs text-slate-400">({meta.plan})</span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300">
                        {meta.sub_category || "Other"}
                      </span>
                      {status !== "Active" && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            isCancelled
                              ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                              : status === "Paused"
                                ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                : "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                          }`}
                        >
                          {status}
                        </span>
                      )}
                      {safeServiceUrl && (
                        <a
                          href={safeServiceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open service page: ${safeServiceUrl}`}
                          className="px-2.5 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-semibold text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 transition-colors"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[180px]">{formatUrlHost(safeServiceUrl)}</span>
                        </a>
                      )}
                    </div>

                    {/* Row 2: Price + Normalized + Renewal Date + Warning */}
                    <div className="flex items-center gap-2.5 flex-wrap text-xs">
                      <span className={`font-bold ${isCancelled ? "text-slate-400" : "text-emerald-400"}`}>
                        ${costNum.toFixed(2)} / {cycle}
                      </span>
                      {cycle.toLowerCase() !== "one-time" && (
                        <span className="text-slate-400">
                          (${monthly.toFixed(2)}/mo · ${yearly.toFixed(2)}/yr)
                        </span>
                      )}
                      {meta.renewal_date && (
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {isCancelled ? "Ended / Last period" : "Renews"} {formatMMDDYYYY(meta.renewal_date)}
                            {!isCancelled && days !== null ? ` (${days >= 0 ? `${days}d` : `${Math.abs(days)}d ago`})` : ""}
                            {!isCancelled ? (autoRenew ? " · Auto" : " · Manual") : ""}
                          </span>
                        </span>
                      )}
                      {days !== null && days >= 0 && days <= 30 && status === "Active" && (
                        <span className={`font-bold ${days <= 3 ? "text-rose-400" : days <= 7 ? "text-amber-400" : "text-slate-200"}`}>
                          {formatCancelCountdown(days)}
                        </span>
                      )}
                    </div>

                    {/* Canceled Notice Banner */}
                    {isCancelled && (
                      <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
                        <Ban className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="font-bold text-rose-300">
                            Subscription canceled{meta.canceled_at ? ` on ${formatMMDDYYYY(meta.canceled_at)}` : ""}
                          </span>
                          {meta.cancel_note ? (
                            <span className="text-rose-100/90"> — {meta.cancel_note}</span>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {/* Row 3: Accounts / Payment / Notes */}
                    {(meta.account || payDisplay || meta.notes) && (
                      <div className="flex items-center gap-3 flex-wrap text-xs pt-0.5">
                        {meta.account && (
                          <span className="text-sky-400">
                            Account: <strong className="font-semibold">{meta.account}</strong>
                          </span>
                        )}
                        {payDisplay && (
                          <span className="text-slate-400">
                            Pay: <span className="text-slate-300">{payDisplay}</span>
                          </span>
                        )}
                        {meta.notes && (
                          <span className="text-violet-300/90 truncate max-w-md">
                            {meta.notes}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right Action Buttons (Mark Canceled, Edit, Duplicate, Delete) */}
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {!isCancelled && updateItem && (
                      <button
                        type="button"
                        onClick={() => openQuickCancel(sub)}
                        title="Mark subscription as canceled"
                        aria-label="Mark subscription as canceled"
                        className="h-9 px-2.5 rounded-xl bg-amber-500/10 hover:bg-rose-500/20 border border-amber-500/30 hover:border-rose-500/40 text-amber-300 hover:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span className="hidden md:inline">Mark Canceled</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(sub)}
                      title="Edit subscription"
                      aria-label="Edit subscription"
                      className="h-9 w-9 rounded-xl bg-slate-900 hover:bg-blue-500/20 border border-slate-700/80 hover:border-blue-500/40 text-blue-400 inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(sub)}
                      title="Duplicate subscription"
                      aria-label="Duplicate subscription"
                      className="h-9 w-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(sub)}
                      title="Delete subscription"
                      aria-label="Delete subscription"
                      className="h-9 w-9 rounded-xl bg-rose-950/40 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Add / Edit Subscription Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl overflow-hidden text-white">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-black flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-emerald-400" />
                <span>{editingItem ? "Edit Service" : "Add Service"}</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false)
                  returnToCallerIfNeeded()
                }}
                className="h-8 w-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs max-h-[80vh] overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Service Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Google Pro, Netflix"
                    className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Plan / Tier</label>
                  <input
                    type="text"
                    value={formData.plan}
                    onChange={(e) => setFormData((p) => ({ ...p, plan: e.target.value }))}
                    placeholder="e.g. Pro, Family, Plus"
                    className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.cost}
                    onChange={(e) => setFormData((p) => ({ ...p, cost: e.target.value }))}
                    placeholder="20.00"
                    className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Billing Cycle</label>
                  <select
                    value={formData.cycle}
                    onChange={(e) => setFormData((p) => ({ ...p, cycle: e.target.value }))}
                    className="w-full h-9 px-2.5 rounded-xl bg-[#131926] border border-slate-700 text-white"
                  >
                    {BILLING_CYCLES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value
                      setFormData((p) => ({
                        ...p,
                        status: nextStatus,
                        autoRenew: nextStatus === "Cancelled" ? false : p.autoRenew,
                        canceledAt:
                          nextStatus === "Cancelled"
                            ? p.canceledAt || getTodayLocalISO()
                            : p.canceledAt,
                      }))
                    }}
                    className="w-full h-9 px-2.5 rounded-xl bg-[#131926] border border-slate-700 text-white"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData((p) => ({ ...p, category: e.target.value }))}
                    className="w-full h-9 px-2.5 rounded-xl bg-[#131926] border border-slate-700 text-white"
                  >
                    {availableCategories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Next Renewal Date</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData((p) => ({ ...p, date: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Account / Email</label>
                  <input
                    type="text"
                    value={formData.account}
                    onChange={(e) => setFormData((p) => ({ ...p, account: e.target.value }))}
                    placeholder="e.g. RB54"
                    className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Payment Method</label>
                  <input
                    type="text"
                    value={formData.paymentMethod}
                    onChange={(e) => setFormData((p) => ({ ...p, paymentMethod: e.target.value }))}
                    placeholder="e.g. PayPal, Visa ••4242"
                    className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Service / Manage URL
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={formData.serviceUrl}
                      onChange={(e) => setFormData((p) => ({ ...p, serviceUrl: e.target.value }))}
                      placeholder="https://one.google.com/settings (direct manage or cancel page)"
                      className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#131926] border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  {normalizeExternalUrl(formData.serviceUrl) && (
                    <a
                      href={normalizeExternalUrl(formData.serviceUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open URL in a new tab"
                      className="h-9 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open</span>
                    </a>
                  )}
                </div>
              </div>

              {formData.status === "Cancelled" && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-300">
                    <Ban className="h-3.5 w-3.5" />
                    <span>Cancellation Details</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Canceled Date</label>
                      <input
                        type="date"
                        value={formData.canceledAt}
                        onChange={(e) => setFormData((p) => ({ ...p, canceledAt: e.target.value }))}
                        className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-rose-500/35 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">Cancellation Note</label>
                      <input
                        type="text"
                        value={formData.cancelNote}
                        onChange={(e) => setFormData((p) => ({ ...p, cancelNote: e.target.value }))}
                        placeholder="e.g. Canceled via Google One before renewal"
                        className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-rose-500/35 text-white focus:outline-none focus:border-rose-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formData.autoRenew}
                  onChange={(e) => setFormData((p) => ({ ...p, autoRenew: e.target.checked }))}
                  className="accent-emerald-500"
                />
                <span>Auto-renew enabled</span>
              </label>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => setFormData((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Projects, cancellation reminders, login hints..."
                  className="w-full p-3 rounded-xl bg-[#131926] border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false)
                    returnToCallerIfNeeded()
                  }}
                  className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                >
                  {returnToPage ? "Cancel & Return" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer"
                >
                  {editingItem ? "Save Changes" : returnToPage ? "Add Service & Return" : "Add Service"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Mark Canceled Modal */}
      {cancelingItem && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0d111a] border border-rose-500/40 shadow-2xl overflow-hidden text-white">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-black flex items-center gap-2">
                <Ban className="h-4 w-4 text-rose-400" />
                <span>Mark Canceled</span>
              </h3>
              <button
                type="button"
                onClick={() => setCancelingItem(null)}
                className="h-8 w-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmQuickCancel} className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-300">
                Mark <strong className="text-white">{cancelingItem.title || cancelingItem.name}</strong> as canceled and turn off auto-renew.
              </p>
              {normalizeExternalUrl(cancelingItem.item_metadata?.service_url) && (
                <a
                  href={normalizeExternalUrl(cancelingItem.item_metadata?.service_url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-9 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open {formatUrlHost(normalizeExternalUrl(cancelingItem.item_metadata?.service_url)!)} to cancel first</span>
                </a>
              )}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">Canceled Date</label>
                <input
                  type="date"
                  value={quickCancelDate}
                  onChange={(e) => setQuickCancelDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">Cancellation Note (optional)</label>
                <input
                  type="text"
                  value={quickCancelNote}
                  onChange={(e) => setQuickCancelNote(e.target.value)}
                  placeholder="e.g. Canceled on Google One, confirmation email saved"
                  className="w-full h-9 px-3 rounded-xl bg-[#131926] border border-slate-700 text-white focus:outline-none focus:border-rose-400"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCancelingItem(null)}
                  className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                >
                  Keep Active
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-black cursor-pointer"
                >
                  Confirm Canceled
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
