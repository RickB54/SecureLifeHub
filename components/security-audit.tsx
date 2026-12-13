"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { useRouter } from "next/navigation"
import {
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  AlertCircle,
  Shield,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  ExternalLink,
  Search,
  Copy,
  Clock,
  Lock,
  Layers,
  X,
} from "lucide-react"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/components/auth-provider"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import ReusedPasswordsTab, { type ScannedVaultItemForReuse } from "@/components/security-audit/ReusedPasswordsTab"
import { readItemReuseWorkflow } from "@/lib/reused-passwords"

export interface AuditCriteria {
  /** Passwords shorter than minMediumLength are Low (Weak). */
  minMediumLength: number
  /** Passwords >= minHighLength (and meeting char rules) are High (Strong). Between minMediumLength and minHighLength - 1 are Medium (Fair). */
  minHighLength: number
  /** Minimum character classes (upper, lower, number, symbol) required to reach Medium */
  minClassesForMedium: number
  /** Character classes required to reach High (Strong) */
  requireUpperForHigh: boolean
  requireLowerForHigh: boolean
  requireNumberForHigh: boolean
  requireSymbolForHigh: boolean
  /** Flag reused passwords */
  flagReused: boolean
  /** Flag common/sequential patterns (e.g. password, 123456, qwerty) */
  flagCommonPatterns: boolean
  /** Flag passwords older than N months (0 = disabled) */
  staleMonths: number
  /** Exclude archived vault records from audit */
  excludeArchived: boolean
}

const AUDIT_CRITERIA_LS_KEY = "slh_security_audit_criteria_v1"

const PRESETS: Record<"relaxed" | "standard" | "strict", { label: string; desc: string; criteria: AuditCriteria }> = {
  relaxed: {
    label: "Relaxed",
    desc: "Low < 8 • Medium 8–11 • High 12+ • Stale 12m",
    criteria: {
      minMediumLength: 8,
      minHighLength: 12,
      minClassesForMedium: 2,
      requireUpperForHigh: true,
      requireLowerForHigh: true,
      requireNumberForHigh: true,
      requireSymbolForHigh: false,
      flagReused: true,
      flagCommonPatterns: true,
      staleMonths: 12,
      excludeArchived: true,
    },
  },
  standard: {
    label: "Standard",
    desc: "Low < 10 • Medium 10–13 • High 14+ • Stale 6m",
    criteria: {
      minMediumLength: 10,
      minHighLength: 14,
      minClassesForMedium: 2,
      requireUpperForHigh: true,
      requireLowerForHigh: true,
      requireNumberForHigh: true,
      requireSymbolForHigh: true,
      flagReused: true,
      flagCommonPatterns: true,
      staleMonths: 6,
      excludeArchived: true,
    },
  },
  strict: {
    label: "Strict",
    desc: "Low < 12 • Medium 12–15 • High 16+ • Stale 3m",
    criteria: {
      minMediumLength: 12,
      minHighLength: 16,
      minClassesForMedium: 3,
      requireUpperForHigh: true,
      requireLowerForHigh: true,
      requireNumberForHigh: true,
      requireSymbolForHigh: true,
      flagReused: true,
      flagCommonPatterns: true,
      staleMonths: 3,
      excludeArchived: true,
    },
  },
}

const COMMON_WEAK_PATTERNS = [
  "password",
  "123456",
  "12345678",
  "qwerty",
  "letmein",
  "welcome",
  "admin",
  "iloveyou",
  "monkey",
  "dragon",
  "football",
  "baseball",
  "abc123",
  "111111",
  "000000",
  "passw0rd",
]

/**
 * Non-secret extracted features for a password record.
 * Plaintext passwords are NEVER stored in React state or rendered in the DOM.
 */
interface ExtractedPasswordFeature {
  id: string
  title: string
  website: string
  username: string
  category: string
  isArchived: boolean
  updatedAt: string | null
  length: number
  isMissing: boolean
  hasUpper: boolean
  hasLower: boolean
  hasNumber: boolean
  hasSymbol: boolean
  classCount: number
  isCommon: boolean
  /** Non-reversible local group id shared only by identical non-empty passwords in this scan */
  reuseGroupId: number | null
}

type StrengthLevel = "missing" | "low" | "medium" | "high"
type FilterTab = "all" | "low" | "medium" | "high" | "reused" | "old" | "missing"

interface ScoredAuditItem {
  id: string
  title: string
  website: string
  username: string
  category: string
  length: number
  strength: StrengthLevel
  reusedCount: number
  isOld: boolean
  ageLabel: string
  reasons: string[]
  hasUpper: boolean
  hasLower: boolean
  hasNumber: boolean
  hasSymbol: boolean
}

function getAgeMonthsAndLabel(dateStr: string | null, now: Date): { months: number; label: string } {
  if (!dateStr) return { months: 999, label: "Unknown" }
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return { months: 999, label: "Unknown" }
  const diffMs = Math.max(0, now.getTime() - d.getTime())
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  const months = days / 30.4375
  if (days === 0) return { months: 0, label: "Today" }
  if (days === 1) return { months: 0, label: "Yesterday" }
  if (days < 30) return { months, label: `${days} days ago` }
  const wholeMonths = Math.floor(months)
  if (wholeMonths === 1) return { months, label: "1 month ago" }
  if (wholeMonths < 12) return { months, label: `${wholeMonths} months ago` }
  const years = Math.floor(wholeMonths / 12)
  return { months, label: years === 1 ? "1 year ago" : `${years} years ago` }
}

function scoreFeature(
  f: ExtractedPasswordFeature,
  criteria: AuditCriteria,
  reuseGroupSizes: Map<number, number>,
  now: Date
): ScoredAuditItem {
  const reasons: string[] = []
  const reusedCount = f.reuseGroupId !== null ? reuseGroupSizes.get(f.reuseGroupId) || 1 : 0
  const isReused = criteria.flagReused && reusedCount > 1
  const { months, label: ageLabel } = getAgeMonthsAndLabel(f.updatedAt, now)
  const isOld = criteria.staleMonths > 0 && months >= criteria.staleMonths

  let strength: StrengthLevel = "high"

  if (f.isMissing) {
    strength = "missing"
    reasons.push("No password saved")
  } else {
    const meetsMediumLength = f.length >= criteria.minMediumLength
    const meetsHighLength = f.length >= criteria.minHighLength
    const meetsMediumClasses = f.classCount >= criteria.minClassesForMedium

    const missingHighClasses: string[] = []
    if (criteria.requireUpperForHigh && !f.hasUpper) missingHighClasses.push("uppercase")
    if (criteria.requireLowerForHigh && !f.hasLower) missingHighClasses.push("lowercase")
    if (criteria.requireNumberForHigh && !f.hasNumber) missingHighClasses.push("number")
    if (criteria.requireSymbolForHigh && !f.hasSymbol) missingHighClasses.push("symbol")

    if (criteria.flagCommonPatterns && f.isCommon) {
      strength = "low"
      reasons.push("Matches common weak pattern")
    } else if (!meetsMediumLength) {
      strength = "low"
      reasons.push(`Shorter than ${criteria.minMediumLength} chars (${f.length})`)
    } else if (!meetsMediumClasses) {
      strength = "low"
      reasons.push(`Needs at least ${criteria.minClassesForMedium} character types`)
    } else if (!meetsHighLength || missingHighClasses.length > 0) {
      strength = "medium"
      if (!meetsHighLength) {
        reasons.push(`Length ${f.length} (needs ${criteria.minHighLength}+ for High)`)
      }
      if (missingHighClasses.length > 0) {
        reasons.push(`Missing ${missingHighClasses.join(", ")} for High`)
      }
    } else {
      strength = "high"
    }
  }

  if (isReused) reasons.push(`Reused across ${reusedCount} records`)
  if (isOld) reasons.push(`Older than ${criteria.staleMonths} months`)

  return {
    id: f.id,
    title: f.title,
    website: f.website,
    username: f.username,
    category: f.category,
    length: f.length,
    strength,
    reusedCount: isReused ? reusedCount : 0,
    isOld,
    ageLabel,
    reasons,
    hasUpper: f.hasUpper,
    hasLower: f.hasLower,
    hasNumber: f.hasNumber,
    hasSymbol: f.hasSymbol,
  }
}

function extractPasswordFeaturesFromList(items: ScannedVaultItemForReuse[]): ExtractedPasswordFeature[] {
  const reuseMap = new Map<string, number>()
  let nextGroupId = 1

  return items.map((rec) => {
    const rawPw = rec.currentPassword || ""
    const trimmed = rawPw.trim()
    const isMissing = trimmed.length === 0
    const hasUpper = /[A-Z]/.test(rawPw)
    const hasLower = /[a-z]/.test(rawPw)
    const hasNumber = /\d/.test(rawPw)
    const hasSymbol = /[^A-Za-z0-9]/.test(rawPw)
    const classCount = [hasUpper, hasLower, hasNumber, hasSymbol].filter(Boolean).length
    const lowerPw = rawPw.toLowerCase()
    const isCommon =
      !isMissing &&
      (COMMON_WEAK_PATTERNS.some((pat) => lowerPw.includes(pat)) || /^(.)\1{4,}$/.test(rawPw))

    let reuseGroupId: number | null = null
    if (!isMissing) {
      const existing = reuseMap.get(rawPw)
      if (existing !== undefined) {
        reuseGroupId = existing
      } else {
        reuseGroupId = nextGroupId++
        reuseMap.set(rawPw, reuseGroupId)
      }
    }

    return {
      id: rec.id,
      title: rec.title,
      website: rec.website,
      username: rec.username,
      category: rec.category,
      isArchived: rec.isArchived,
      updatedAt: rec.updatedAt,
      length: rawPw.length,
      isMissing,
      hasUpper,
      hasLower,
      hasNumber,
      hasSymbol,
      classCount,
      isCommon,
      reuseGroupId,
    }
  })
}

export default function SecurityAudit({
  records,
  securityAuditData,
  setSecurityAuditData,
  updateItem,
}: {
  records: any[]
  securityAuditData: any
  setSecurityAuditData: (data: any) => void
  updateItem?: (
    id: string,
    updates: any,
    options?: { skipRefresh?: boolean; throwOnError?: boolean; silentToast?: boolean }
  ) => Promise<any>
}) {
  const router = useRouter()
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState<"overview" | "reused">("overview")
  const [criteria, setCriteria] = useState<AuditCriteria>(PRESETS.standard.criteria)
  const [criteriaOpen, setCriteriaOpen] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all")
  const [isScanning, setIsScanning] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [lastScannedAt, setLastScannedAt] = useState<string | null>(null)
  const [features, setFeatures] = useState<ExtractedPasswordFeature[] | null>(null)
  const [scannedItems, setScannedItems] = useState<ScannedVaultItemForReuse[]>([])
  const [visibleCount, setVisibleCount] = useState(80)

  // Clear in-memory scanned passwords immediately on user change / sign-out
  useEffect(() => {
    setFeatures(null)
    setScannedItems([])
    setLastScannedAt(null)
    setScanError(null)
  }, [user?.id])

  // Hydrate saved audit criteria from localStorage (hydration-safe)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(AUDIT_CRITERIA_LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setCriteria((prev) => ({
            ...prev,
            ...parsed,
            minMediumLength: Math.max(4, Math.min(20, Number(parsed.minMediumLength ?? prev.minMediumLength))),
            minHighLength: Math.max(8, Math.min(32, Number(parsed.minHighLength ?? prev.minHighLength))),
          }))
        }
      }
    } catch {}
  }, [])

  const updateCriteria = useCallback((updater: (prev: AuditCriteria) => AuditCriteria) => {
    setCriteria((prev) => {
      let next = updater(prev)
      // Ensure minHighLength is always at least minMediumLength + 1
      if (next.minHighLength <= next.minMediumLength) {
        next = { ...next, minHighLength: Math.min(32, next.minMediumLength + 1) }
      }
      try {
        localStorage.setItem(AUDIT_CRITERIA_LS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  const vaultPasswordRecords = useMemo(
    () =>
      (records || []).filter((r: any) => {
        if (!r || (r.type !== "password" && r.type !== "login")) return false
        const cat = String(r.category || "").toLowerCase()
        return cat !== "medications" && cat !== "health records"
      }),
    [records]
  )

  /**
   * On-demand Security Audit scan:
   * Fetches ONLY `{ id, password, updated_at }` plus rows that already have reuse_workflow metadata,
   * reuses already-loaded Vault details in memory, and extracts features in memory (zero polling, no select *).
   */
  const runSecurityAudit = useCallback(async () => {
    if (!user?.id) {
      toast.error("Please sign in to run Security Audit")
      return
    }
    setIsScanning(true)
    setScanError(null)
    try {
      const [pwRes, wfRes] = await Promise.all([
        supabase
          .from("vault_items")
          .select("id, password, updated_at")
          .eq("user_id", user.id)
          .in("type", ["password", "login"]),
        supabase
          .from("vault_items")
          .select("id, updated_at, item_metadata")
          .eq("user_id", user.id)
          .in("type", ["password", "login"])
          .not("item_metadata->reuse_workflow", "is", null),
      ])

      if (pwRes.error) throw pwRes.error
      if (wfRes.error) throw wfRes.error

      const pwById = new Map<string, { password: string; updatedAt: string | null }>()
      for (const row of pwRes.data || []) {
        pwById.set(row.id, {
          password: typeof row.password === "string" ? row.password : "",
          updatedAt: row.updated_at || null,
        })
      }

      const metaById = new Map<string, any>()
      for (const row of wfRes.data || []) {
        metaById.set(row.id, row.item_metadata)
      }

      const builtItems: ScannedVaultItemForReuse[] = vaultPasswordRecords.map((rec: any) => {
        const dbPw = pwById.get(rec.id)
        const rawPw = dbPw
          ? dbPw.password
          : typeof rec.password === "string"
            ? rec.password
            : ""
        const mergedMeta = metaById.has(rec.id) ? metaById.get(rec.id) : rec.item_metadata
        return {
          id: rec.id,
          title: String(rec.title || rec.website || rec.username || "Untitled"),
          website: String(rec.website || ""),
          username: String(rec.username || ""),
          category: String(rec.category || "Logins"),
          isArchived: Boolean(rec.is_archived || rec.isArchived),
          updatedAt: dbPw?.updatedAt || rec.updated_at || rec.updatedAt || rec.created_at || null,
          currentPassword: rawPw,
          notes: typeof rec.notes === "string" ? rec.notes : rec._detailsLoaded ? null : undefined,
          item_metadata: mergedMeta,
          _detailsHydrated: Boolean(rec._detailsLoaded),
          workflow: readItemReuseWorkflow(mergedMeta),
        }
      })

      pwById.clear()
      metaById.clear()

      const extracted = extractPasswordFeaturesFromList(builtItems)
      setScannedItems(builtItems)
      setFeatures(extracted)
      const scannedAt = new Date().toISOString()
      setLastScannedAt(scannedAt)
      toast.success(`Audited ${extracted.length} Vault passwords`)
    } catch {
      const msg = "Failed to run security audit"
      setScanError(msg)
      toast.error(msg)
    } finally {
      setIsScanning(false)
    }
  }, [vaultPasswordRecords, user?.id])

  // Keep extracted overview features synchronized in memory whenever scannedItems mutates
  useEffect(() => {
    if (features === null || scannedItems.length === 0) return
    setFeatures(extractPasswordFeaturesFromList(scannedItems))
  }, [scannedItems]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleHydrateItemDetails = useCallback(
    async (ids: string[]): Promise<Record<string, ScannedVaultItemForReuse>> => {
      const uniqueIds = Array.from(new Set(ids.filter(Boolean)))
      const resultMap: Record<string, ScannedVaultItemForReuse> = {}
      const byId = new Map(scannedItems.map((it) => [it.id, it]))
      const missingIds: string[] = []

      for (const id of uniqueIds) {
        const cur = byId.get(id)
        if (cur && cur._detailsHydrated) {
          resultMap[id] = cur
        } else {
          missingIds.push(id)
        }
      }

      if (missingIds.length === 0 || !user?.id) {
        return resultMap
      }

      const { data, error } = await supabase
        .from("vault_items")
        .select("id, password, notes, item_metadata, updated_at")
        .eq("user_id", user.id)
        .in("id", missingIds)

      if (error) throw new Error("Failed to load selected Vault item details")

      const hydratedById = new Map<string, any>((data || []).map((r: any) => [r.id, r]))
      for (const id of missingIds) {
        const cur = byId.get(id)
        const row = hydratedById.get(id)
        if (cur && row) {
          resultMap[id] = {
            ...cur,
            currentPassword: typeof row.password === "string" ? row.password : cur.currentPassword,
            notes: typeof row.notes === "string" ? row.notes : null,
            item_metadata: row.item_metadata ?? cur.item_metadata ?? {},
            updatedAt: row.updated_at || cur.updatedAt,
            _detailsHydrated: true,
            workflow: readItemReuseWorkflow(row.item_metadata ?? cur.item_metadata),
          }
        }
      }

      setScannedItems((prev) => prev.map((item) => resultMap[item.id] || item))
      return resultMap
    },
    [scannedItems, user?.id]
  )

  const handlePersistRowUpdates = useCallback(
    async (
      updates: Array<{
        id: string
        password?: string
        notes?: string | null
        item_metadata: Record<string, any>
      }>
    ) => {
      if (!user?.id || updates.length === 0) return

      for (const upd of updates) {
        const payload: any = {
          item_metadata: upd.item_metadata,
        }
        if (upd.password !== undefined) payload.password = upd.password
        if (upd.notes !== undefined) payload.notes = upd.notes

        if (updateItem) {
          const ok = await updateItem(upd.id, payload, {
            skipRefresh: true,
            throwOnError: true,
            silentToast: true,
          })
          if (!ok) throw new Error("Failed to save item update")
        } else {
          const { error } = await supabase
            .from("vault_items")
            .update({ ...payload, updated_at: new Date().toISOString() })
            .eq("id", upd.id)
            .eq("user_id", user.id)
          if (error) throw new Error("Failed to save item update")
        }
      }

      const updMap = new Map(updates.map((u) => [u.id, u]))
      const nowIso = new Date().toISOString()
      setScannedItems((prev) =>
        prev.map((item) => {
          const u = updMap.get(item.id)
          if (!u) return item
          return {
            ...item,
            currentPassword: u.password !== undefined ? u.password : item.currentPassword,
            notes: u.notes !== undefined ? u.notes : item.notes,
            item_metadata: u.item_metadata,
            updatedAt: nowIso,
            _detailsHydrated: true,
            workflow: readItemReuseWorkflow(u.item_metadata),
          }
        })
      )
    },
    [user?.id, updateItem]
  )

  // Re-score instantly in-memory whenever features or criteria change (ZERO extra DB calls!)
  const auditSummary = useMemo(() => {
    if (!features) return null
    const now = new Date()
    const scoped = criteria.excludeArchived ? features.filter((f) => !f.isArchived) : features

    // Count reuse sizes within the active scope
    const groupSizes = new Map<number, number>()
    for (const f of scoped) {
      if (f.reuseGroupId !== null) {
        groupSizes.set(f.reuseGroupId, (groupSizes.get(f.reuseGroupId) || 0) + 1)
      }
    }

    const items = scoped.map((f) => scoreFeature(f, criteria, groupSizes, now))

    let low = 0
    let medium = 0
    let high = 0
    let missing = 0
    let reused = 0
    let old = 0

    for (const it of items) {
      if (it.strength === "low") low++
      else if (it.strength === "medium") medium++
      else if (it.strength === "high") high++
      else missing++
      if (it.reusedCount > 1) reused++
      if (it.isOld) old++
    }

    // Proportional 0–100 health score (meaningful even with 600+ passwords)
    const total = items.length
    let score = 100
    if (total > 0) {
      const strengthPoints = (high * 100 + medium * 65 + low * 20 + missing * 0) / total
      const reusePenalty = criteria.flagReused ? (reused / total) * 25 : 0
      const agePenalty = criteria.staleMonths > 0 ? (old / total) * 10 : 0
      score = Math.max(0, Math.min(100, Math.round(strengthPoints - reusePenalty - agePenalty)))
    }

    return {
      total,
      score,
      low,
      medium,
      high,
      missing,
      reused,
      old,
      items,
    }
  }, [features, criteria])

  // Sync summary back up to parent state if provided
  useEffect(() => {
    if (!auditSummary) return
    setSecurityAuditData({
      score: auditSummary.score,
      weak: auditSummary.low,
      medium: auditSummary.medium,
      strong: auditSummary.high,
      reused: auditSummary.reused,
      old: auditSummary.old,
      missing: auditSummary.missing,
      lastRun: lastScannedAt || new Date().toISOString(),
      passwordsData: auditSummary.items.map((it) => ({
        id: it.id,
        name: it.title,
        strength: it.strength,
        reused: it.reusedCount > 1 ? "Yes" : "No",
        lastChange: it.ageLabel,
      })),
    })
  }, [auditSummary, lastScannedAt, setSecurityAuditData])

  const filteredItems = useMemo(() => {
    if (!auditSummary) return []
    const q = searchQuery.trim().toLowerCase()
    return auditSummary.items
      .filter((it) => {
        if (activeFilter === "low" && it.strength !== "low") return false
        if (activeFilter === "medium" && it.strength !== "medium") return false
        if (activeFilter === "high" && it.strength !== "high") return false
        if (activeFilter === "missing" && it.strength !== "missing") return false
        if (activeFilter === "reused" && it.reusedCount <= 1) return false
        if (activeFilter === "old" && !it.isOld) return false
        if (q) {
          const hay = `${it.title} ${it.website} ${it.username} ${it.category}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        const order: Record<StrengthLevel, number> = { missing: 0, low: 1, medium: 2, high: 3 }
        if (order[a.strength] !== order[b.strength]) return order[a.strength] - order[b.strength]
        return a.title.localeCompare(b.title)
      })
  }, [auditSummary, activeFilter, searchQuery])

  useEffect(() => {
    setVisibleCount(80)
  }, [activeFilter, searchQuery, criteria])

  const scoreColor =
    !auditSummary
      ? "text-slate-400"
      : auditSummary.score >= 80
        ? "text-emerald-300"
        : auditSummary.score >= 55
          ? "text-amber-300"
          : "text-rose-300"

  const scoreLabel =
    !auditSummary
      ? "Not scanned yet"
      : auditSummary.score >= 80
        ? "Strong"
        : auditSummary.score >= 55
          ? "Fair"
          : "Needs Attention"

  const reusedGroupCount = useMemo(() => {
    const counts = new Map<string, number>()
    for (const it of scannedItems) {
      if (criteria.excludeArchived && it.isArchived) continue
      if (!it.currentPassword || !it.currentPassword.trim()) continue
      counts.set(it.currentPassword, (counts.get(it.currentPassword) || 0) + 1)
    }
    let groups = 0
    for (const c of counts.values()) {
      if (c > 1) groups++
    }
    return groups
  }, [scannedItems, criteria.excludeArchived])

  return (
    <div className="space-y-4 pb-20 max-w-6xl mx-auto px-1 sm:px-0 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <HealthTooltip content="Return to Vault Passwords">
            <button
              type="button"
              onClick={() => router.push("/?page=passwords")}
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-4 w-4" /> Vault
            </button>
          </HealthTooltip>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-white flex items-center gap-2">
              <Shield className="h-5 w-5 text-cyan-300 shrink-0" /> Security Audit
            </h1>
            <p className="text-xs text-slate-400">
              On-demand password strength, reuse &amp; age scanner ({vaultPasswordRecords.length} Vault records)
            </p>
          </div>
        </div>

        <HealthTooltip content="Scan your Vault logins on demand without loading passwords on initial page open">
          <button
            type="button"
            disabled={isScanning}
            onClick={runSecurityAudit}
            className="h-10 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isScanning ? "animate-spin" : ""}`} />
            <span>{isScanning ? "Scanning Vault..." : features ? "Re-run Security Audit" : "Run Security Audit"}</span>
          </button>
        </HealthTooltip>
      </div>

      {/* Security Audit Sub-Tabs */}
      <div className="p-1.5 rounded-2xl bg-slate-900/90 border border-white/10 inline-flex flex-wrap gap-1.5 w-full sm:w-auto">
        <HealthTooltip content="View overall Vault score, password strength criteria, and item health breakdown">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`flex-1 sm:flex-initial h-9 px-4 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === "overview"
                ? "bg-cyan-600 text-white shadow"
                : "text-slate-300 hover:bg-white/5"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>Strength &amp; Overview</span>
          </button>
        </HealthTooltip>

        <HealthTooltip content="Group shared passwords, build & stage unique replacements, confirm one by one, and manage restore points">
          <button
            type="button"
            onClick={() => setActiveTab("reused")}
            className={`flex-1 sm:flex-initial h-9 px-4 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === "reused"
                ? "bg-violet-600 text-white shadow"
                : "text-slate-300 hover:bg-white/5"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Reused Passwords</span>
            {features && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-bold">
                {reusedGroupCount}
              </span>
            )}
          </button>
        </HealthTooltip>
      </div>

      {activeTab === "reused" ? (
        <ReusedPasswordsTab
          hasScanned={Boolean(features)}
          isScanning={isScanning}
          onRunScan={runSecurityAudit}
          scannedItems={scannedItems}
          excludeArchived={criteria.excludeArchived}
          onHydrateItemDetails={handleHydrateItemDetails}
          onPersistRowUpdates={handlePersistRowUpdates}
          onOpenInVault={(id) => router.push(`/?page=passwords&record=${encodeURIComponent(id)}`)}
        />
      ) : (
        <>

      {/* Configurable Audit Criteria Panel (Low / Medium / High ranges & rules) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setCriteriaOpen((v) => !v)}
          aria-expanded={criteriaOpen}
          className="w-full px-4 py-3 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            {criteriaOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            )}
            <SlidersHorizontal className="h-4 w-4 text-cyan-300 shrink-0" />
            <span className="text-xs font-black uppercase tracking-wider text-cyan-200">
              Audit Criteria &amp; Strength Ranges
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300 hidden sm:inline">
              Low &lt;{criteria.minMediumLength} • Med {criteria.minMediumLength}–{criteria.minHighLength - 1} • High {criteria.minHighLength}+
            </span>
          </div>
          <span className="text-[11px] text-slate-400 shrink-0">
            {features ? "Updates live" : "Saved on this device"}
          </span>
        </button>

        {criteriaOpen && (
          <div className="p-4 border-t border-white/10 space-y-4 text-xs">
            {/* Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Presets:</span>
              {(Object.keys(PRESETS) as Array<keyof typeof PRESETS>).map((key) => {
                const preset = PRESETS[key]
                const isMatch =
                  criteria.minMediumLength === preset.criteria.minMediumLength &&
                  criteria.minHighLength === preset.criteria.minHighLength &&
                  criteria.staleMonths === preset.criteria.staleMonths &&
                  criteria.requireSymbolForHigh === preset.criteria.requireSymbolForHigh
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateCriteria(() => ({ ...preset.criteria }))}
                    title={preset.desc}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      isMatch
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-100"
                        : "bg-slate-950 border-white/10 text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>

            {/* Low / Medium / High Length Range Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Low (Weak) range */}
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black uppercase tracking-wider text-rose-200">Low (Weak)</span>
                  <span className="font-mono font-bold text-rose-200">&lt; {criteria.minMediumLength} chars</span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Shorter than {criteria.minMediumLength} characters, fewer than {criteria.minClassesForMedium} character types, or common pattern.
                </p>
              </div>

              {/* Medium (Fair) range */}
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black uppercase tracking-wider text-amber-200">Medium (Fair)</span>
                  <span className="font-mono font-bold text-amber-200">
                    {criteria.minMediumLength}–{criteria.minHighLength - 1} chars
                  </span>
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">Minimum length for Medium: <strong>{criteria.minMediumLength}</strong></span>
                  <input
                    type="range"
                    min={6}
                    max={16}
                    value={criteria.minMediumLength}
                    onChange={(e) => updateCriteria((p) => ({ ...p, minMediumLength: Number(e.target.value) }))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </label>
              </div>

              {/* High (Strong) range */}
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black uppercase tracking-wider text-emerald-200">High (Strong)</span>
                  <span className="font-mono font-bold text-emerald-200">{criteria.minHighLength}+ chars</span>
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">Minimum length for High: <strong>{criteria.minHighLength}</strong></span>
                  <input
                    type="range"
                    min={Math.max(8, criteria.minMediumLength + 1)}
                    max={24}
                    value={criteria.minHighLength}
                    onChange={(e) => updateCriteria((p) => ({ ...p, minHighLength: Number(e.target.value) }))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Character & Policy Rules */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Required Character Types (for High / Strong)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: "requireUpperForHigh", label: "Uppercase (A–Z)" },
                    { key: "requireLowerForHigh", label: "Lowercase (a–z)" },
                    { key: "requireNumberForHigh", label: "Numbers (0–9)" },
                    { key: "requireSymbolForHigh", label: "Symbols (!@#)" },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean((criteria as any)[item.key])}
                        onChange={(e) => updateCriteria((p) => ({ ...p, [item.key]: e.target.checked }))}
                        className="accent-cyan-500"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
                <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/5">
                  <span className="text-slate-400">Min character types for Medium</span>
                  <select
                    value={criteria.minClassesForMedium}
                    onChange={(e) => updateCriteria((p) => ({ ...p, minClassesForMedium: Number(e.target.value) }))}
                    className="h-7 px-2 rounded-lg bg-slate-900 border border-white/10 text-slate-200"
                  >
                    <option value={1}>1 type</option>
                    <option value={2}>2 types</option>
                    <option value={3}>3 types</option>
                    <option value={4}>All 4 types</option>
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Reuse, Age &amp; Scope Rules
                </div>
                <div className="space-y-2">
                  <label className="flex items-center justify-between gap-2 text-slate-200 cursor-pointer">
                    <span>Flag reused passwords</span>
                    <input
                      type="checkbox"
                      checked={criteria.flagReused}
                      onChange={(e) => updateCriteria((p) => ({ ...p, flagReused: e.target.checked }))}
                      className="accent-cyan-500"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-slate-200 cursor-pointer">
                    <span>Flag common / sequential patterns</span>
                    <input
                      type="checkbox"
                      checked={criteria.flagCommonPatterns}
                      onChange={(e) => updateCriteria((p) => ({ ...p, flagCommonPatterns: e.target.checked }))}
                      className="accent-cyan-500"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-slate-200 cursor-pointer">
                    <span>Exclude archived records</span>
                    <input
                      type="checkbox"
                      checked={criteria.excludeArchived}
                      onChange={(e) => updateCriteria((p) => ({ ...p, excludeArchived: e.target.checked }))}
                      className="accent-cyan-500"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-200">Flag passwords older than</span>
                    <select
                      value={criteria.staleMonths}
                      onChange={(e) => updateCriteria((p) => ({ ...p, staleMonths: Number(e.target.value) }))}
                      className="h-7 px-2 rounded-lg bg-slate-900 border border-white/10 text-slate-200"
                    >
                      <option value={0}>Off (ignore age)</option>
                      <option value={3}>3 months</option>
                      <option value={6}>6 months</option>
                      <option value={12}>12 months</option>
                      <option value={24}>24 months</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Error banner */}
      {scanError && (
        <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{scanError}</span>
          <button
            type="button"
            onClick={runSecurityAudit}
            className="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Pre-scan prompt (explains on-demand scan so passwords stay unloaded until requested) */}
      {!auditSummary ? (
        <div className="p-10 rounded-2xl bg-slate-900/70 border border-white/10 text-center space-y-3">
          <Lock className="h-10 w-10 text-cyan-300 mx-auto" />
          <h2 className="text-base font-black text-white">Ready to Audit {vaultPasswordRecords.length} Passwords</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            For security and low bandwidth, Vault does not load plaintext passwords until you run a scan. Set your Low / Medium / High criteria above and click <strong>Run Security Audit</strong> — plaintext passwords are checked in memory and discarded immediately.
          </p>
          <button
            type="button"
            disabled={isScanning}
            onClick={runSecurityAudit}
            className="h-10 px-5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isScanning ? "animate-spin" : ""}`} />
            <span>{isScanning ? "Scanning Vault..." : "Run Security Audit Now"}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Score + Clickable Breakdown Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
            <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-slate-900/80 border border-white/10 flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Score</span>
              <div className={`text-2xl font-black ${scoreColor}`}>{auditSummary.score}%</div>
              <span className="text-[11px] text-slate-400">{scoreLabel}</span>
            </div>

            {[
              { id: "low", label: "Low (Weak)", count: auditSummary.low, cls: "border-rose-500/30 bg-rose-500/10 text-rose-200" },
              { id: "medium", label: "Medium (Fair)", count: auditSummary.medium, cls: "border-amber-500/30 bg-amber-500/10 text-amber-200" },
              { id: "high", label: "High (Strong)", count: auditSummary.high, cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200" },
              { id: "reused", label: "Reused", count: auditSummary.reused, cls: "border-violet-500/30 bg-violet-500/10 text-violet-200" },
              { id: "old", label: "Old / Stale", count: auditSummary.old, cls: "border-sky-500/30 bg-sky-500/10 text-sky-200" },
              { id: "missing", label: "No Password", count: auditSummary.missing, cls: "border-slate-600/40 bg-slate-800/60 text-slate-200" },
            ].map((card) => {
              const active = activeFilter === card.id
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setActiveFilter(active ? "all" : (card.id as FilterTab))}
                  className={`p-3.5 rounded-2xl border text-left flex flex-col justify-between cursor-pointer transition-all ${
                    card.cls
                  } ${active ? "ring-2 ring-cyan-400" : "hover:brightness-110"}`}
                >
                  <span className="text-[10px] font-black uppercase tracking-wider opacity-85">{card.label}</span>
                  <div className="text-2xl font-black">{card.count}</div>
                  <span className="text-[10px] opacity-75">
                    {auditSummary.total > 0 ? `${Math.round((card.count / auditSummary.total) * 100)}%` : "0%"}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Search & Filter Bar */}
          <div className="p-2 rounded-2xl bg-slate-900/85 border border-white/10 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search audited records..."
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-950 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {activeFilter !== "all" && (
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className="h-9 px-3 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Filter: {activeFilter}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {reusedGroupCount > 0 && (
              <HealthTooltip content="Open the Reused Passwords tab to replace shared passwords safely">
                <button
                  type="button"
                  onClick={() => setActiveTab("reused")}
                  className="h-9 px-3 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/35 text-xs font-bold text-violet-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Fix {reusedGroupCount} Reused Group{reusedGroupCount === 1 ? "" : "s"} →</span>
                </button>
              </HealthTooltip>
            )}

            <span className="text-[11px] text-slate-400 px-2">
              Showing {Math.min(visibleCount, filteredItems.length)} of {filteredItems.length}
            </span>
          </div>

          {/* Results List */}
          <div className="rounded-2xl border border-white/10 bg-slate-900/75 divide-y divide-white/5 overflow-hidden">
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No records match this filter.
              </div>
            ) : (
              filteredItems.slice(0, visibleCount).map((item) => {
                const badgeCls =
                  item.strength === "high"
                    ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-200"
                    : item.strength === "medium"
                      ? "bg-amber-500/15 border-amber-500/30 text-amber-200"
                      : item.strength === "low"
                        ? "bg-rose-500/15 border-rose-500/30 text-rose-200"
                        : "bg-slate-700/40 border-slate-600/40 text-slate-300"

                const strengthText =
                  item.strength === "high"
                    ? "High"
                    : item.strength === "medium"
                      ? "Medium"
                      : item.strength === "low"
                        ? "Low"
                        : "Missing"

                return (
                  <div
                    key={item.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {item.strength === "high" ? (
                          <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : item.strength === "medium" ? (
                          <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                        )}
                        <span className="text-sm font-bold text-white truncate">{item.title}</span>
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${badgeCls}`}>
                          {strengthText}
                        </span>
                        {item.length > 0 && (
                          <span className="text-[11px] font-mono text-slate-400">{item.length} chars</span>
                        )}
                        {item.reusedCount > 1 && (
                          <span className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-[10px] font-bold text-violet-200 inline-flex items-center gap-1">
                            <Copy className="h-2.5 w-2.5" /> Reused ×{item.reusedCount}
                          </span>
                        )}
                        {item.isOld && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-200 inline-flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" /> {item.ageLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-400">
                        {item.username && <span className="truncate max-w-[220px]">{item.username}</span>}
                        {item.reasons.length > 0 && (
                          <span className="text-slate-300">• {item.reasons.join(" • ")}</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => router.push(`/?page=passwords&record=${encodeURIComponent(item.id)}`)}
                      className="h-8 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center cursor-pointer"
                    >
                      <span>Open in Vault</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                )
              })
            )}
          </div>

          {visibleCount < filteredItems.length && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 100)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Load more ({filteredItems.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
        </>
      )}
    </div>
  )
}
