"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  GitCompare,
  HelpCircle,
  Loader2,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "./auth-provider"
import { HEALTH_LABELS } from "@/lib/health-labels"
import { SYMPTOM_LIBRARY_GROUPS } from "@/lib/symptom-library"
import {
  FREQUENCY_TIER_META,
  POPULAR_CONDITIONS_DEFAULT,
  POPULAR_CONDITIONS_STORAGE_KEY,
  fetchConditionDetail,
  runSymptomMatcher,
  searchConditions,
  type ConditionDetailData,
  type ConditionPhenotypeItem,
  type ConditionSearchHit,
  type FrequencyTier,
  type SymptomMatchCandidate,
} from "@/lib/condition-explorer-api"
import {
  CONDITION_WATCH_STATUS_OPTIONS,
  createConditionWatch,
  createIssueEntry,
  deleteConditionWatch,
  fetchAllConditionWatch,
  fetchHealthIssues,
  fetchIssueEntries,
  getCachedAllConditionWatch,
  getCachedHealthIssues,
  getTodayIsoLocal,
  linkItemToIssue,
  searchHpoSymptoms,
  updateConditionWatch,
  type HealthConditionWatch,
  type HealthIssue,
} from "@/lib/health-issues-api"
import { saveQuestion } from "./doctor-visit-hub/doctor-visit-api"
import { SmartSelect } from "./health-ui/smart-select"
import { HealthTooltip } from "./health-ui/health-tooltip"

const SAFETY_SHORT_NOTE =
  "For information only. Not a diagnosis. Talk to your doctor."

const EDUCATIONAL_BANNER =
  "Educational only, not a diagnosis. These lists come from research databases that emphasize rare diseases. They cannot tell how common a condition is, and everyday causes (such as eczema, contact dermatitis, infections, medication reactions or vitamin deficiencies) often fit the same symptoms. Many symptoms fit many conditions. Use this to prepare questions for your doctor."

const EMERGENCY_BANNER =
  "Sudden weakness, trouble speaking, vision loss, chest pain or trouble breathing needs urgent care."

interface BasketSymptom {
  name: string
  hpo_id: string | null
  severity: number
}

const CE_SECTIONS_STORAGE_KEY = "slh_condition_explorer_sections_v1"
const CE_ALL_SECTION_KEYS = [
  "basket",
  "searchResults",
  "linkedIssues",
  "medlineplus",
  "symptoms",
  "matcher",
  "compare",
  "watchlist",
] as const

export interface ConditionExplorerProps {
  initialConditionId?: string | null
  initialIssueId?: string | null
  onOpenHelp?: (targetId?: string) => void
  onOpenIssue?: (issueId: string) => void
}

export default function ConditionExplorerPage({
  initialConditionId,
  initialIssueId,
  onOpenHelp,
  onOpenIssue,
}: ConditionExplorerProps) {
  const { user } = useAuth()
  const userId = user?.id || ""

  const [mode, setMode] = useState<"search" | "matcher" | "compare" | "watchlist">("search")
  const [issues, setIssues] = useState<HealthIssue[]>(() => getCachedHealthIssues(userId) || [])
  const [watchlist, setWatchlist] = useState<HealthConditionWatch[]>(() => getCachedAllConditionWatch(userId) || [])
  const [selectedIssueId, setSelectedIssueId] = useState<string>(initialIssueId || "")

  // Popular chips (editable, persisted in localStorage via useEffect)
  const [popularChips, setPopularChips] = useState<string[]>(POPULAR_CONDITIONS_DEFAULT)
  const [editingPopular, setEditingPopular] = useState(false)
  const [newPopularDraft, setNewPopularDraft] = useState("")

  useEffect(() => {
    try {
      const raw = localStorage.getItem(POPULAR_CONDITIONS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) setPopularChips(parsed)
      }
    } catch {
      // ignore
    }
  }, [])

  const savePopularChips = (next: string[]) => {
    setPopularChips(next)
    try {
      localStorage.setItem(POPULAR_CONDITIONS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Load user's issues & watchlist once (cached in memory, zero polling)
  useEffect(() => {
    if (!userId) return
    let mounted = true
    Promise.all([fetchHealthIssues(userId), fetchAllConditionWatch(userId)]).then(([iss, wl]) => {
      if (!mounted) return
      setIssues(iss)
      setWatchlist(wl)
      if (!selectedIssueId && initialIssueId) setSelectedIssueId(initialIssueId)
      else if (!selectedIssueId && iss.length > 0) setSelectedIssueId(iss[0].id)
    })
    return () => {
      mounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  // Per-section collapse state remembered on device (read in useEffect — zero hydration mismatch)
  const [sectionOpenMap, setSectionOpenMap] = useState<Record<string, boolean>>({})
  const [symptomGroupOpenMap, setSymptomGroupOpenMap] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CE_SECTIONS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setSectionOpenMap(parsed)
      }
    } catch {
      // ignore
    }
  }, [])
  const isSecOpen = (k: string) => (k in sectionOpenMap ? sectionOpenMap[k] : true)
  const toggleSec = (k: string) => {
    const next = { ...sectionOpenMap, [k]: !isSecOpen(k) }
    setSectionOpenMap(next)
    try {
      localStorage.setItem(CE_SECTIONS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }
  const allSectionsOpen = CE_ALL_SECTION_KEYS.every((k) => isSecOpen(k))
  const toggleAllSections = () => {
    const nextVal = !allSectionsOpen
    const next: Record<string, boolean> = {}
    CE_ALL_SECTION_KEYS.forEach((k) => {
      next[k] = nextVal
    })
    setSectionOpenMap(next)
    try {
      localStorage.setItem(CE_SECTIONS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Search & Autocomplete state
  const [searchQuery, setSearchQuery] = useState("")
  const [searchHits, setSearchHits] = useState<ConditionSearchHit[]>([])
  const [searchUnavailable, setSearchUnavailable] = useState(false)
  const [searching, setSearching] = useState(false)
  const [activeCondition, setActiveCondition] = useState<ConditionDetailData | null>(null)
  const [loadingCondition, setLoadingCondition] = useState(false)
  const [symptomSort, setSymptomSort] = useState<"frequency" | "system" | "az" | "checked">("frequency")
  const [symptomFilterSearch, setSymptomFilterSearch] = useState("")
  const [showOnlyCheckedSymptoms, setShowOnlyCheckedSymptoms] = useState(false)

  // My Symptoms Basket (user explicitly ticks symptoms; never marked present without tick)
  const [basket, setBasket] = useState<BasketSymptom[]>([])
  const [addingBasketToIssue, setAddingBasketToIssue] = useState(false)

  // Symptom Matcher state
  const [matcherQuery, setMatcherQuery] = useState("")
  const [matcherLibraryOpen, setMatcherLibraryOpen] = useState(false)
  const [matcherRunning, setMatcherRunning] = useState(false)
  const [matcherResults, setMatcherResults] = useState<SymptomMatchCandidate[] | null>(null)
  const [matcherRetrievedAt, setMatcherRetrievedAt] = useState<string>("")
  const [matcherError, setMatcherError] = useState<string | null>(null)
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null)
  const [matcherSort, setMatcherSort] = useState<"overlap" | "az">("overlap")
  const [matcherMinOverlap, setMatcherMinOverlap] = useState<number>(1)

  // Watchlist sort & filter
  const [watchlistSort, setWatchlistSort] = useState<"status" | "name" | "date">("status")
  const [watchlistStatusFilter, setWatchlistStatusFilter] = useState<string>("all")

  // Compare state (2 to 4 conditions)
  const [compareItems, setCompareItems] = useState<ConditionDetailData[]>([])
  const [loadingCompareAdd, setLoadingCompareAdd] = useState(false)
  const [compareSearch, setCompareSearch] = useState("")

  // Handle ?condition=<mondoId> or ?issue=<id> deep links
  useEffect(() => {
    if (initialConditionId) {
      setMode("search")
      handleOpenCondition({ mondoId: initialConditionId, name: initialConditionId })
    } else if (initialIssueId && userId) {
      setSelectedIssueId(initialIssueId)
      setMode("matcher")
      loadIssueSymptomsIntoBasket(initialIssueId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConditionId, initialIssueId, userId])

  // Debounced autocomplete search
  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 2) {
      setSearchHits([])
      setSearchUnavailable(false)
      return
    }
    const t = setTimeout(async () => {
      setSearching(true)
      const res = await searchConditions(q)
      setSearchHits(res.items)
      setSearchUnavailable(Boolean(res.unavailable))
      setSearching(false)
    }, 300)
    return () => clearTimeout(t)
  }, [searchQuery])

  const handleOpenCondition = async (params: { mondoId?: string | null; name?: string | null }) => {
    setMode("search")
    setSearchHits([])
    setLoadingCondition(true)
    const detail = await fetchConditionDetail(params)
    setActiveCondition(detail)
    setLoadingCondition(false)
  }

  const toggleBasketSymptom = (name: string, hpoId?: string | null) => {
    setBasket((prev) => {
      const exists = prev.some((s) => s.name.toLowerCase() === name.toLowerCase())
      if (exists) return prev.filter((s) => s.name.toLowerCase() !== name.toLowerCase())
      return [...prev, { name, hpo_id: hpoId || null, severity: 5 }]
    })
  }

  const loadIssueSymptomsIntoBasket = async (issueId: string) => {
    if (!userId || !issueId) return
    const entries = await fetchIssueEntries(userId, issueId)
    const symEntries = entries.filter((e) => e.entry_type === "symptom" && e.data?.name)
    if (symEntries.length === 0) {
      toast.info("This issue has no logged symptoms yet")
      return
    }
    setBasket((prev) => {
      const next = [...prev]
      for (const s of symEntries) {
        const name = String(s.data.name)
        if (!next.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
          next.push({
            name,
            hpo_id: s.data.hpo_id || null,
            severity: Number(s.data.severity ?? 5),
          })
        }
      }
      return next
    })
    toast.success(`Loaded ${symEntries.length} symptom${symEntries.length === 1 ? "" : "s"} from issue`)
  }

  const handleCopyBasketToIssue = async () => {
    if (!userId || !selectedIssueId || basket.length === 0) {
      toast.error("Select an issue and tick at least one symptom")
      return
    }
    setAddingBasketToIssue(true)
    try {
      const existing = await fetchIssueEntries(userId, selectedIssueId)
      const existingNames = new Set(
        existing.filter((e) => e.entry_type === "symptom").map((e) => String(e.data?.name || "").toLowerCase())
      )
      let addedCount = 0
      for (const item of basket) {
        if (existingNames.has(item.name.toLowerCase())) continue
        await createIssueEntry(userId, {
          issue_id: selectedIssueId,
          entry_type: "symptom",
          entry_date: getTodayIsoLocal(),
          date_text: null,
          data: {
            name: item.name,
            hpo_id: item.hpo_id,
            severity: item.severity,
            frequency: "Comes and goes",
            last_noticed: getTodayIsoLocal(),
          },
        })
        addedCount++
      }
      const issTitle = issues.find((i) => i.id === selectedIssueId)?.title || "issue"
      toast.success(
        addedCount > 0
          ? `Added ${addedCount} ticked symptom${addedCount === 1 ? "" : "s"} to "${issTitle}"`
          : `All ticked symptoms are already in "${issTitle}"`
      )
    } catch (err: any) {
      toast.error(err?.message || "Could not copy symptoms to issue")
    } finally {
      setAddingBasketToIssue(false)
    }
  }

  // Symptom Matcher: resolve every basket symptom to an HPO id via NLM HPO search, then call Monarch similarity
  const handleRunSymptomMatcher = async () => {
    if (basket.length === 0) {
      toast.error("Tick or add at least one symptom first")
      return
    }
    setMatcherRunning(true)
    setMatcherError(null)
    try {
      const resolvedIds: string[] = []
      const updatedBasket = [...basket]
      for (let i = 0; i < updatedBasket.length; i++) {
        const s = updatedBasket[i]
        if (s.hpo_id && /^HP:\d+$/i.test(s.hpo_id)) {
          resolvedIds.push(s.hpo_id)
        } else {
          const hits = await searchHpoSymptoms(s.name)
          if (hits.length > 0) {
            updatedBasket[i] = { ...s, hpo_id: hits[0].hpo_id }
            resolvedIds.push(hits[0].hpo_id)
          }
        }
      }
      setBasket(updatedBasket)

      if (resolvedIds.length === 0) {
        setMatcherResults([])
        setMatcherError("Could not match those symptom terms in NLM HPO. Try shorter plain-language terms.")
        return
      }

      const res = await runSymptomMatcher(resolvedIds)
      setMatcherRetrievedAt(res.retrievedAt)
      if (res.unavailable) {
        setMatcherError(res.error || "Source unavailable")
        setMatcherResults([])
      } else {
        setMatcherResults(res.results)
      }
    } finally {
      setMatcherRunning(false)
    }
  }

  // Add condition to Health Issue ("I am curious") or standalone Watchlist
  const handleWatchCondition = async (cond: ConditionDetailData, targetIssueId: string | null) => {
    if (!userId) {
      toast.error("Sign in to save to your watchlist")
      return
    }
    try {
      const created = await createConditionWatch(userId, {
        condition_name: cond.name,
        mondo_id: cond.mondo_id,
        medlineplus_url: cond.medlineplus?.url || null,
        status: "I am curious",
        issue_id: targetIssueId,
        doctor_id: null,
        notes: null,
        show_in_visit_mode: false,
      })
      setWatchlist((prev) => [created, ...prev])
      toast.success(
        targetIssueId
          ? `Added "${cond.name}" to issue as "I am curious"`
          : `Added "${cond.name}" to your Watchlist`
      )
    } catch (err: any) {
      toast.error(err?.message || "Could not save condition")
    }
  }

  // Add condition question chip linked to selected issue
  const handleAddConditionQuestion = async (questionText: string) => {
    if (!userId) {
      toast.error("Sign in to add questions")
      return
    }
    try {
      const saved = await saveQuestion({ question: questionText, answered: false }, userId)
      if (saved?.id && selectedIssueId) {
        await linkItemToIssue(userId, selectedIssueId, "question", saved.id)
      }
      toast.success(
        selectedIssueId
          ? "Question added and linked to selected Health Issue"
          : "Question added to Questions for Doctor"
      )
    } catch (err: any) {
      toast.error(err?.message || "Could not add question")
    }
  }

  // Add condition to Compare (up to 4)
  const handleAddToCompare = async (params: { mondoId?: string | null; name: string }) => {
    if (compareItems.length >= 4) {
      toast.info("You can compare up to 4 conditions at a time")
      return
    }
    if (compareItems.some((c) => c.name.toLowerCase() === params.name.toLowerCase())) {
      setMode("compare")
      return
    }
    setLoadingCompareAdd(true)
    const detail = await fetchConditionDetail(params)
    setCompareItems((prev) => [...prev, detail])
    setLoadingCompareAdd(false)
    setMode("compare")
  }

  const basketNameSet = useMemo(() => new Set(basket.map((b) => b.name.toLowerCase())), [basket])

  // Group, sort & filter active condition phenotypes (frequency, system, A-Z, Checked first + search + Show only checked)
  const groupedPhenotypes = useMemo(() => {
    if (!activeCondition) return []
    const q = symptomFilterSearch.trim().toLowerCase()
    const filtered = activeCondition.phenotypes.filter((p) => {
      if (showOnlyCheckedSymptoms && !basketNameSet.has(p.name.toLowerCase())) return false
      if (q && !p.name.toLowerCase().includes(q) && !p.body_system.toLowerCase().includes(q)) return false
      return true
    })

    if (symptomSort === "az" || symptomSort === "checked") {
      const sorted = [...filtered].sort((a, b) => {
        if (symptomSort === "checked") {
          const ca = basketNameSet.has(a.name.toLowerCase()) ? 0 : 1
          const cb = basketNameSet.has(b.name.toLowerCase()) ? 0 : 1
          if (ca !== cb) return ca - cb
        }
        return a.name.localeCompare(b.name)
      })
      return [[symptomSort === "checked" ? "Checked first" : "All symptoms (A–Z)", sorted] as [string, ConditionPhenotypeItem[]]]
    }

    const groups = new Map<string, ConditionPhenotypeItem[]>()
    for (const p of filtered) {
      const key =
        symptomSort === "frequency"
          ? FREQUENCY_TIER_META[p.frequency_tier]?.label +
            (FREQUENCY_TIER_META[p.frequency_tier]?.range ? ` (${FREQUENCY_TIER_META[p.frequency_tier].range})` : "")
          : p.body_system
      const arr = groups.get(key) || []
      arr.push(p)
      groups.set(key, arr)
    }
    const entries = Array.from(groups.entries())
    if (symptomSort === "frequency") {
      const tierOrder = new Map(
        Object.values(FREQUENCY_TIER_META).map((m) => [m.label + (m.range ? ` (${m.range})` : ""), m.order])
      )
      entries.sort((a, b) => (tierOrder.get(a[0]) ?? 99) - (tierOrder.get(b[0]) ?? 99))
    } else {
      entries.sort((a, b) => a[0].localeCompare(b[0]))
    }
    return entries
  }, [activeCondition, symptomSort, symptomFilterSearch, showOnlyCheckedSymptoms, basketNameSet])

  const filteredSortedMatcherResults = useMemo(() => {
    if (!matcherResults) return null
    const list = matcherResults.filter((c) => c.matched_count >= matcherMinOverlap)
    return [...list].sort((a, b) =>
      matcherSort === "az" ? a.name.localeCompare(b.name) : b.matched_count - a.matched_count
    )
  }, [matcherResults, matcherMinOverlap, matcherSort])

  const filteredSortedWatchlist = useMemo(() => {
    const list = watchlist.filter((w) => watchlistStatusFilter === "all" || w.status === watchlistStatusFilter)
    return [...list].sort((a, b) => {
      if (watchlistSort === "name") return a.condition_name.localeCompare(b.condition_name)
      if (watchlistSort === "date") return (b.created_at || "").localeCompare(a.created_at || "")
      return a.status.localeCompare(b.status) || a.condition_name.localeCompare(b.condition_name)
    })
  }, [watchlist, watchlistStatusFilter, watchlistSort])

  const moveCompareCol = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= compareItems.length) return
    const next = [...compareItems]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    setCompareItems(next)
  }

  // Compare matrix
  const compareMatrix = useMemo(() => {
    const symptomNames = new Map<string, string>()
    for (const c of compareItems) {
      for (const p of c.phenotypes) {
        symptomNames.set(p.name.toLowerCase(), p.name)
      }
    }
    const basketLow = new Set(basket.map((b) => b.name.toLowerCase()))
    const rows = Array.from(symptomNames.entries())
      .map(([low, display]) => {
        const perCond = compareItems.map((c) => {
          const hit = c.phenotypes.find((p) => p.name.toLowerCase() === low)
          return hit ? FREQUENCY_TIER_META[hit.frequency_tier].label : "—"
        })
        const presentCount = perCond.filter((x) => x !== "—").length
        return { low, display, hasLogged: basketLow.has(low), perCond, presentCount }
      })
      .sort((a, b) => {
        if (a.hasLogged !== b.hasLogged) return a.hasLogged ? -1 : 1
        if (a.presentCount !== b.presentCount) return b.presentCount - a.presentCount
        return a.display.localeCompare(b.display)
      })
    return rows.slice(0, 80)
  }, [compareItems, basket])

  const selectedIssueObj = issues.find((i) => i.id === selectedIssueId) || null

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-white flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-indigo-400" />
            {HEALTH_LABELS.CONDITION_EXPLORER}
            {onOpenHelp && (
              <HealthTooltip content={`Open ${HEALTH_LABELS.CONDITION_EXPLORER} Help guide`}>
                <button
                  type="button"
                  onClick={() => onOpenHelp("condition-explorer")}
                  className="p-1 text-gray-400 hover:text-indigo-400 cursor-pointer"
                  aria-label={`${HEALTH_LABELS.CONDITION_EXPLORER} Help`}
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
              </HealthTooltip>
            )}
          </h2>
          <p className="text-xs text-gray-400">Look up conditions and compare symptoms</p>
        </div>

        {/* Mode Tabs + Expand/Collapse all */}
        <div className="flex flex-wrap items-center gap-1.5">
          <HealthTooltip content={allSectionsOpen ? "Collapse all Condition Explorer sections" : "Expand all Condition Explorer sections"}>
            <button
              type="button"
              onClick={toggleAllSections}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 inline-flex items-center gap-1 cursor-pointer"
            >
              {allSectionsOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{allSectionsOpen ? "Collapse all" : "Expand all"}</span>
            </button>
          </HealthTooltip>
          {(
            [
              {
                id: "search",
                label: "Find symptoms of a disease",
                short: "Lookup",
                tip: "Disease → Symptoms: type any disease or condition to see its MedlinePlus summary and full Monarch/HPO symptom list",
                icon: Search,
              },
              {
                id: "matcher",
                label: "Find diseases from my symptoms",
                short: "Symptom Matcher",
                tip: "Symptoms → Possible Diseases: enter or tick your symptoms to find conditions whose listed features overlap them",
                icon: Sparkles,
              },
              {
                id: "compare",
                label: `Compare (${compareItems.length})`,
                short: `Compare (${compareItems.length})`,
                tip: "Compare 2 to 4 conditions side by side with frequency tiers and MedlinePlus summaries",
                icon: GitCompare,
              },
              {
                id: "watchlist",
                label: `Watchlist (${watchlist.length})`,
                short: `Watchlist (${watchlist.length})`,
                tip: "View and manage conditions you are tracking or have linked to a Health Issue",
                icon: Bookmark,
              },
            ] as const
          ).map((t) => (
            <HealthTooltip key={t.id} content={t.tip}>
              <button
                type="button"
                onClick={() => setMode(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                  mode === t.id
                    ? "bg-indigo-600 border-indigo-500 text-white"
                    : "bg-white/5 border-white/10 text-gray-300 hover:text-white"
                }`}
              >
                <t.icon className="h-3.5 w-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            </HealthTooltip>
          ))}
        </div>
      </div>

      {/* MY SYMPTOMS BASKET (collapsible, shared across Search, Matcher & Compare) */}
      <div className="rounded-2xl bg-black border border-white/15 overflow-hidden">
        <HealthTooltip content="Your ticked symptoms basket — copy ticked symptoms to a Health Issue or run Symptom Matcher">
          <button
            type="button"
            onClick={() => toggleSec("basket")}
            aria-expanded={isSecOpen("basket")}
            className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
          >
            <div className="flex items-center gap-2">
              <ShoppingBasket className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-black uppercase tracking-wider text-white">
                My Symptoms Basket ({basket.length} ticked)
              </span>
            </div>
            {isSecOpen("basket") ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
          </button>
        </HealthTooltip>

        {isSecOpen("basket") && (
          <div className="p-3.5 border-t border-white/10 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {issues.length > 0 && (
                <div className="w-56">
                  <SmartSelect
                    fieldKey="condition_explorer_issue_chooser"
                    value={selectedIssueId}
                    onChange={setSelectedIssueId}
                    defaults={issues.map((i) => ({ value: i.id, label: i.title }))}
                    placeholder="Choose Health Issue..."
                    compact
                  />
                </div>
              )}
              {selectedIssueId && (
                <button
                  type="button"
                  onClick={() => loadIssueSymptomsIntoBasket(selectedIssueId)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold cursor-pointer"
                >
                  Load issue&apos;s symptoms
                </button>
              )}
              {basket.length > 0 && selectedIssueObj && (
                <button
                  type="button"
                  disabled={addingBasketToIssue}
                  onClick={handleCopyBasketToIssue}
                  className="px-3 py-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 font-bold cursor-pointer disabled:opacity-50"
                >
                  {addingBasketToIssue ? "Adding..." : `Add to "${selectedIssueObj.title}" symptoms`}
                </button>
              )}
              {basket.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("matcher")
                    handleRunSymptomMatcher()
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-200 font-bold cursor-pointer"
                >
                  Match conditions →
                </button>
              )}
            </div>

            {basket.length === 0 ? (
              <p className="text-gray-500 italic">
                Tick symptoms on any condition page or load them from a Health Issue. Symptoms are never marked present without your tick.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {basket.map((b) => (
                  <div
                    key={b.name}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200"
                  >
                    <span className="font-semibold">{b.name}</span>
                    <label className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                      <span>Sev</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={b.severity}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(10, Number(e.target.value) || 0))
                          setBasket((prev) => prev.map((x) => (x.name === b.name ? { ...x, severity: v } : x)))
                        }}
                        className="w-10 px-1 py-0.5 rounded bg-black border border-amber-500/30 text-center text-white"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => toggleBasketSymptom(b.name)}
                      className="text-amber-300 hover:text-white cursor-pointer"
                      aria-label={`Remove ${b.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODE 1: CONDITION SEARCH & DETAIL                                     */}
      {/* ===================================================================== */}
      {mode === "search" && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-black border border-white/15 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <HealthTooltip content="Search any disease or condition to view its MedlinePlus summary and Monarch/HPO symptom list">
                <h3 className="text-sm font-black text-white inline-flex items-center gap-1.5">
                  <Search className="h-4 w-4 text-indigo-400" />
                  <span>Find symptoms of a disease (Lookup)</span>
                </h3>
              </HealthTooltip>
              {onOpenHelp && (
                <HealthTooltip content="Open Hub Manual: Find a disease's symptoms (Lookup)">
                  <button
                    type="button"
                    onClick={() => onOpenHelp("condition-explorer")}
                    aria-label="Help: Find a disease's symptoms (Lookup)"
                    className="p-1 rounded-lg text-gray-400 hover:text-indigo-400 hover:bg-white/5 cursor-pointer"
                  >
                    <HelpCircle className="h-4 w-4" />
                  </button>
                </HealthTooltip>
              )}
            </div>
            <div className="relative">
              <Search className="h-4 w-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && searchQuery.trim().length >= 2) {
                    e.preventDefault()
                    handleOpenCondition({ name: searchQuery.trim() })
                  }
                }}
                placeholder="Search any disease or condition (e.g. Lupus, Contact dermatitis, Multiple sclerosis)..."
                className="w-full pl-9 pr-24 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
              <HealthTooltip content="Look up this disease in MedlinePlus and Monarch Initiative / HPO">
                <button
                  type="button"
                  disabled={searchQuery.trim().length < 2}
                  onClick={() => handleOpenCondition({ name: searchQuery.trim() })}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {searching ? "..." : "Look up"}
                </button>
              </HealthTooltip>
            </div>

            {searchUnavailable && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                Source unavailable — could not reach Monarch Initiative right now. Try again or press Look up for cached results.
              </div>
            )}

            {!searching && !searchUnavailable && searchQuery.trim().length >= 2 && searchHits.length === 0 && !activeCondition && (
              <p className="text-[11px] text-gray-400">
                No autocomplete suggestions for &ldquo;{searchQuery.trim()}&rdquo; — press <strong>Look up</strong> to check MedlinePlus directly.
              </p>
            )}

            {searchHits.length > 0 && (
              <div className="divide-y divide-white/10 rounded-xl bg-slate-950 border border-white/15 max-h-56 overflow-y-auto">
                <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-300 bg-white/[0.02]">
                  Did you mean…? (Monarch Initiative)
                </div>
                {searchHits.map((hit) => (
                  <button
                    key={hit.mondo_id}
                    type="button"
                    onClick={() => handleOpenCondition({ mondoId: hit.mondo_id, name: hit.name })}
                    className="w-full px-3 py-2 text-left hover:bg-white/[0.04] cursor-pointer"
                  >
                    <div className="text-xs font-bold text-white">{hit.name}</div>
                    {hit.description && <div className="text-[11px] text-gray-400 line-clamp-1">{hit.description}</div>}
                  </button>
                ))}
              </div>
            )}

            {/* Editable Popular Chips */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">Popular conditions</span>
                <button
                  type="button"
                  onClick={() => setEditingPopular((v) => !v)}
                  className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                >
                  {editingPopular ? "Done editing" : "Edit chips"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {popularChips.map((chip) => (
                  <span key={chip} className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-gray-200">
                    <button
                      type="button"
                      onClick={() => handleOpenCondition({ name: chip })}
                      className="px-2.5 py-1 hover:text-indigo-300 cursor-pointer"
                    >
                      {chip}
                    </button>
                    {editingPopular && (
                      <button
                        type="button"
                        onClick={() => savePopularChips(popularChips.filter((c) => c !== chip))}
                        className="pr-2 text-gray-400 hover:text-red-400 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {editingPopular && (
                <div className="flex gap-2 pt-1">
                  <input
                    value={newPopularDraft}
                    onChange={(e) => setNewPopularDraft(e.target.value)}
                    placeholder="Add a popular condition chip..."
                    className="flex-1 px-2.5 py-1 rounded-xl bg-black border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newPopularDraft.trim() && !popularChips.includes(newPopularDraft.trim())) {
                        savePopularChips([...popularChips, newPopularDraft.trim()])
                        setNewPopularDraft("")
                      }
                    }}
                    className="px-3 py-1 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              )}
            </div>
          </div>

          {loadingCondition && (
            <div className="py-10 text-center text-xs text-gray-400">
              <Loader2 className="h-5 w-5 inline mr-2 animate-spin text-indigo-400" /> Fetching from MedlinePlus &amp; Monarch Initiative...
            </div>
          )}

          {!loadingCondition && activeCondition && (
            <div className="rounded-2xl bg-black border border-white/15 p-4 space-y-4 text-xs">
              {/* Mandatory Safety Note on Lookup Results */}
              <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>{SAFETY_SHORT_NOTE}</span>
              </div>

              {activeCondition.unavailable && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200">
                  {activeCondition.error || "Source unavailable — MedlinePlus or Monarch did not respond."}
                </div>
              )}

              {!activeCondition.unavailable && !activeCondition.medlineplus && activeCondition.phenotypes.length === 0 && (
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-300">
                  No matching condition found in MedlinePlus or Monarch Initiative / HPO for &ldquo;{activeCondition.name}&rdquo;. Try a shorter or more standard medical term.
                </div>
              )}

              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-white">{activeCondition.name}</h3>
                  <div className="text-[11px] text-gray-400 mt-0.5 flex flex-wrap items-center gap-2">
                    <span>
                      Source:{" "}
                      {activeCondition.medlineplus?.url ? (
                        <a href={activeCondition.medlineplus.url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">
                          MedlinePlus (NLM/NIH)
                        </a>
                      ) : (
                        "MedlinePlus (NLM/NIH)"
                      )}{" "}
                      and{" "}
                      {activeCondition.monarch_url ? (
                        <a href={activeCondition.monarch_url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">
                          Monarch Initiative / Human Phenotype Ontology
                        </a>
                      ) : (
                        "Monarch Initiative / Human Phenotype Ontology"
                      )}
                      , retrieved {activeCondition.retrievedAt}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedIssueObj && (
                    <button
                      type="button"
                      onClick={() => handleWatchCondition(activeCondition, selectedIssueObj.id)}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/35 text-rose-200 font-bold cursor-pointer"
                    >
                      Add to &ldquo;{selectedIssueObj.title}&rdquo; as under consideration
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleWatchCondition(activeCondition, null)}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-200 font-bold cursor-pointer"
                  >
                    + Add to my watchlist
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddToCompare({ mondoId: activeCondition.mondo_id, name: activeCondition.name })}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/35 text-indigo-200 font-bold cursor-pointer"
                  >
                    Compare
                  </button>
                </div>
              </div>

              {/* Linked Health Issues (collapsible) */}
              {(() => {
                const linkedWatch = watchlist.filter(
                  (w) =>
                    w.issue_id &&
                    ((activeCondition.mondo_id && w.mondo_id === activeCondition.mondo_id) ||
                      w.condition_name.toLowerCase() === activeCondition.name.toLowerCase())
                )
                if (linkedWatch.length === 0) return null
                return (
                  <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleSec("linkedIssues")}
                      aria-expanded={isSecOpen("linkedIssues")}
                      className="w-full px-3 py-2 flex items-center justify-between text-left cursor-pointer hover:bg-white/[0.03]"
                    >
                      <span className="text-[10px] font-black uppercase text-rose-300">Linked issues ({linkedWatch.length})</span>
                      {isSecOpen("linkedIssues") ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                    </button>
                    {isSecOpen("linkedIssues") && (
                      <div className="px-3 pb-2.5 flex flex-wrap items-center gap-1.5">
                        {linkedWatch.map((w) => {
                          const iss = issues.find((i) => i.id === w.issue_id)
                          if (!iss) return null
                          return (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => onOpenIssue?.(iss.id)}
                              className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-200 text-[10px] font-bold cursor-pointer"
                            >
                              {iss.title} ({w.status})
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* MedlinePlus Plain-Language Summary (collapsible) */}
              <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSec("medlineplus")}
                  aria-expanded={isSecOpen("medlineplus")}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                >
                  <span className="text-[11px] font-black uppercase tracking-wider text-cyan-300">
                    MedlinePlus Summary (NLM/NIH)
                  </span>
                  {isSecOpen("medlineplus") ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                </button>
                {isSecOpen("medlineplus") && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-white/5 space-y-2">
                    {activeCondition.medlineplus?.url && (
                      <a
                        href={activeCondition.medlineplus.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-bold"
                      >
                        Full MedlinePlus page <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {activeCondition.medlineplus?.summary ? (
                      <p className="text-gray-200 leading-relaxed">{activeCondition.medlineplus.summary}</p>
                    ) : (
                      <p className="text-gray-500 italic">MedlinePlus did not return a Health Topics summary for this exact term.</p>
                    )}
                    {activeCondition.medlineplus?.specialistNote && (
                      <div className="p-2 rounded-lg bg-cyan-500/5 border border-cyan-500/20 text-cyan-200">
                        <strong>Specialist note from MedlinePlus:</strong> {activeCondition.medlineplus.specialistNote}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Questions Chips */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                  Add question for your doctor (tap to add)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    `Could ${activeCondition.name} explain my symptoms? What test would help rule it in or out?`,
                    "Which specialist should evaluate this?",
                    "What else could cause these symptoms?",
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleAddConditionQuestion(q)}
                      className="px-2.5 py-1 rounded-full bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/25 text-purple-200 text-[11px] cursor-pointer text-left"
                    >
                      + {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Monarch / HPO Symptoms as Checkboxes (collapsible section + collapsible groups + sort/filter) */}
              <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSec("symptoms")}
                  aria-expanded={isSecOpen("symptoms")}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] cursor-pointer text-left"
                >
                  <span className="text-[11px] font-black uppercase tracking-wider text-white">
                    Listed Symptoms &amp; Features (Monarch / HPO: {activeCondition.phenotypes.length})
                  </span>
                  {isSecOpen("symptoms") ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                </button>

                {isSecOpen("symptoms") && (
                  <div className="p-3.5 border-t border-white/5 space-y-2.5">
                    {activeCondition.phenotypes.length === 0 ? (
                      <p className="text-gray-500 italic">
                        Monarch Initiative / HPO has no structured symptom list for this condition. Showing MedlinePlus summary above.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative flex-1 min-w-[160px]">
                            <Search className="h-3.5 w-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              value={symptomFilterSearch}
                              onChange={(e) => setSymptomFilterSearch(e.target.value)}
                              placeholder="Search listed symptoms..."
                              className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-black border border-white/15 text-xs text-white"
                            />
                          </div>
                          <HealthTooltip content="Sort listed symptoms by frequency tier, body system, A–Z, or checked first">
                            <select
                              value={symptomSort}
                              onChange={(e) => setSymptomSort(e.target.value as any)}
                              className="px-2.5 py-1 rounded-lg bg-black border border-white/15 text-xs text-white"
                            >
                              <option value="frequency">Sort: Frequency tier</option>
                              <option value="system">Sort: Body system</option>
                              <option value="az">Sort: A–Z</option>
                              <option value="checked">Sort: Checked first</option>
                            </select>
                          </HealthTooltip>
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={showOnlyCheckedSymptoms}
                              onChange={(e) => setShowOnlyCheckedSymptoms(e.target.checked)}
                              className="rounded accent-amber-500"
                            />
                            <span>Show only checked</span>
                          </label>
                          {groupedPhenotypes.length > 1 && (() => {
                            const allGrpOpen = groupedPhenotypes.every(([g]) => symptomGroupOpenMap[g] !== false)
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  const next: Record<string, boolean> = {}
                                  groupedPhenotypes.forEach(([g]) => {
                                    next[g] = !allGrpOpen
                                  })
                                  setSymptomGroupOpenMap(next)
                                }}
                                className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-gray-200 cursor-pointer"
                              >
                                {allGrpOpen ? "Collapse groups" : "Expand groups"}
                              </button>
                            )
                          })()}
                        </div>

                        <div className="space-y-2">
                          {groupedPhenotypes.map(([grpName, items]) => {
                            const grpOpen = symptomGroupOpenMap[grpName] !== false
                            return (
                              <div key={grpName} className="rounded-xl bg-black/40 border border-white/10 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => setSymptomGroupOpenMap((prev) => ({ ...prev, [grpName]: !grpOpen }))}
                                  aria-expanded={grpOpen}
                                  className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-white/[0.03] cursor-pointer"
                                >
                                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300">
                                    {grpName} ({items.length})
                                  </span>
                                  {grpOpen ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
                                </button>
                                {grpOpen && (
                                  <div className="p-2.5 border-t border-white/5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                                    {items.map((p) => {
                                      const checked = basketNameSet.has(p.name.toLowerCase())
                                      return (
                                        <label
                                          key={p.hpo_id}
                                          className={`flex items-center gap-2 px-2 py-1 rounded-lg border cursor-pointer ${
                                            checked
                                              ? "bg-amber-500/15 border-amber-500/40 text-amber-100"
                                              : "bg-black/40 border-white/10 text-gray-300 hover:border-white/25"
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleBasketSymptom(p.name, p.hpo_id)}
                                            className="rounded accent-amber-500"
                                          />
                                          <span className="truncate">{p.name}</span>
                                        </label>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 2: SYMPTOM MATCHER ("Which conditions list these symptoms?")     */}
      {/* ===================================================================== */}
      {mode === "matcher" && (
        <div className="space-y-4 text-xs">
          {/* Mandatory Safety, Educational & Emergency Banners */}
          <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-700 text-slate-200 space-y-2 leading-relaxed">
            <p className="font-bold text-white flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>{SAFETY_SHORT_NOTE}</span>
            </p>
            <p className="font-semibold">{EDUCATIONAL_BANNER}</p>
            <p className="text-amber-300 font-bold">{EMERGENCY_BANNER}</p>
          </div>

          <div className="p-4 rounded-2xl bg-black border border-white/15 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <HealthTooltip content="Enter or tick your symptoms to find conditions in Monarch/HPO whose listed features overlap them">
                  <h3 className="text-sm font-black text-white inline-flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-indigo-400" />
                    <span>Find diseases from my symptoms (Symptom Matcher)</span>
                  </h3>
                </HealthTooltip>
                {onOpenHelp && (
                  <HealthTooltip content="Open Hub Manual: Find possible diseases from my symptoms (Symptom Matcher)">
                    <button
                      type="button"
                      onClick={() => onOpenHelp("condition-explorer")}
                      aria-label="Help: Find possible diseases from my symptoms (Symptom Matcher)"
                      className="p-1 rounded-lg text-gray-400 hover:text-indigo-400 hover:bg-white/5 cursor-pointer"
                    >
                      <HelpCircle className="h-4 w-4" />
                    </button>
                  </HealthTooltip>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMatcherLibraryOpen((v) => !v)}
                className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold cursor-pointer"
              >
                {matcherLibraryOpen ? "Hide symptom library" : "Pick from Symptom library"}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                value={matcherQuery}
                onChange={(e) => setMatcherQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matcherQuery.trim()) {
                    e.preventDefault()
                    toggleBasketSymptom(matcherQuery.trim())
                    setMatcherQuery("")
                  }
                }}
                placeholder="Type any symptom to add to your basket (resolved via NLM HPO)..."
                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (matcherQuery.trim()) {
                    toggleBasketSymptom(matcherQuery.trim())
                    setMatcherQuery("")
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
              >
                + Add symptom
              </button>
              <button
                type="button"
                disabled={matcherRunning || basket.length === 0}
                onClick={handleRunSymptomMatcher}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {matcherRunning ? "Searching Monarch..." : `Find overlapping conditions (${basket.length})`}
              </button>
            </div>

            {matcherLibraryOpen && (
              <div className="max-h-56 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2.5">
                {SYMPTOM_LIBRARY_GROUPS.map((grp) => (
                  <div key={grp.system} className="space-y-1">
                    <div className="text-[10px] font-black uppercase text-gray-400">{grp.system}</div>
                    <div className="flex flex-wrap gap-1">
                      {grp.symptoms.map((s) => {
                        const checked = basketNameSet.has(s.toLowerCase())
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() => toggleBasketSymptom(s)}
                            className={`px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer ${
                              checked
                                ? "bg-amber-500/20 border-amber-500/40 text-amber-200 font-bold"
                                : "bg-black/50 border-white/10 text-gray-300"
                            }`}
                          >
                            {checked ? "✓ " : ""}
                            {s}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {matcherError && (
            <div className="p-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-300">{matcherError}</div>
          )}

          {matcherResults !== null && (!filteredSortedMatcherResults || filteredSortedMatcherResults.length === 0) && !matcherError && (
            <div className="p-4 rounded-2xl bg-black border border-white/15 text-xs text-gray-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                {matcherResults.length === 0
                  ? "No overlapping conditions were returned by Monarch Initiative for those symptom terms. Try broader plain-language symptoms."
                  : `No conditions matched at least ${matcherMinOverlap} of your symptoms (${matcherResults.length} found with fewer direct overlaps).`}
              </span>
              {matcherResults.length > 0 && matcherMinOverlap > 0 && (
                <button
                  type="button"
                  onClick={() => setMatcherMinOverlap(0)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/25 border border-indigo-500/40 text-indigo-200 font-bold cursor-pointer"
                >
                  Show all {matcherResults.length} results
                </button>
              )}
            </div>
          )}

          {filteredSortedMatcherResults && filteredSortedMatcherResults.length > 0 && (
            <div className="rounded-2xl bg-black border border-white/15 overflow-hidden">
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
                <button
                  type="button"
                  onClick={() => toggleSec("matcher")}
                  aria-expanded={isSecOpen("matcher")}
                  className="text-left flex items-center gap-2 cursor-pointer"
                >
                  {isSecOpen("matcher") ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
                  <div>
                    <h4 className="text-sm font-black text-white">
                      Conditions whose listed features overlap your symptoms ({filteredSortedMatcherResults.length})
                    </h4>
                    <p className="text-[11px] text-gray-400">
                      Source: MedlinePlus (NLM/NIH) and Monarch Initiative / Human Phenotype Ontology, retrieved {matcherRetrievedAt}
                    </p>
                  </div>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <HealthTooltip content="Sort matching conditions by most overlapping symptoms or A–Z">
                    <select
                      value={matcherSort}
                      onChange={(e) => setMatcherSort(e.target.value as any)}
                      className="px-2 py-1 rounded-lg bg-black border border-white/15 text-xs text-white"
                    >
                      <option value="overlap">Sort: Best overlap</option>
                      <option value="az">Sort: A–Z</option>
                    </select>
                  </HealthTooltip>
                  <HealthTooltip content="Only show conditions that match at least this many of your ticked symptoms">
                    <label className="inline-flex items-center gap-1 text-[11px] text-gray-300">
                      <span>Matches ≥</span>
                      <input
                        type="number"
                        min={0}
                        max={Math.max(1, basket.length)}
                        value={matcherMinOverlap}
                        onChange={(e) => setMatcherMinOverlap(Math.max(0, Number(e.target.value) || 0))}
                        className="w-12 px-1.5 py-0.5 rounded bg-black border border-white/15 text-center text-white"
                      />
                    </label>
                  </HealthTooltip>
                </div>
              </div>

              {isSecOpen("matcher") && (
              <div className="p-4 border-t border-white/10">
              <div className="divide-y divide-white/10 rounded-xl border border-white/10">
                {filteredSortedMatcherResults.map((cand) => {
                  const open = expandedMatchId === cand.mondo_id
                  return (
                    <div key={cand.mondo_id} className="p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedMatchId(open ? null : cand.mondo_id)}
                          className="text-left flex items-center gap-2 cursor-pointer"
                        >
                          {open ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
                          <span className="font-bold text-white">{cand.name}</span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-200">
                            matches {cand.matched_count} of your {cand.total_input} symptoms
                          </span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenCondition({ mondoId: cand.mondo_id, name: cand.name })}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-cyan-300 font-bold text-[11px] cursor-pointer"
                          >
                            Open condition
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddToCompare({ mondoId: cand.mondo_id, name: cand.name })}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-indigo-300 font-bold text-[11px] cursor-pointer"
                          >
                            Compare
                          </button>
                        </div>
                      </div>

                      {open && (
                        <div className="pl-6 grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                          <div>
                            <div className="text-[10px] font-black uppercase text-slate-300 mb-1">
                              Matched symptoms ({cand.matched_phenotypes.length})
                            </div>
                            <ul className="space-y-0.5 text-slate-200">
                              {cand.matched_phenotypes.map((p) => (
                                <li key={p.hpo_id}>
                                  ✓ {p.name} <span className="text-slate-400">({FREQUENCY_TIER_META[p.frequency_tier].label})</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <div className="text-[10px] font-black uppercase text-slate-400 mb-1">
                              Other listed features (not matched)
                            </div>
                            <ul className="space-y-0.5 text-slate-400 max-h-36 overflow-y-auto">
                              {cand.other_phenotypes.slice(0, 20).map((p) => (
                                <li key={p.hpo_id}>
                                  • {p.name} ({FREQUENCY_TIER_META[p.frequency_tier].label})
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 3: COMPARE (2 to 4 conditions)                                   */}
      {/* ===================================================================== */}
      {mode === "compare" && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-black border border-white/15 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={compareSearch}
                onChange={(e) => setCompareSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && compareSearch.trim()) {
                    e.preventDefault()
                    handleAddToCompare({ name: compareSearch.trim() })
                    setCompareSearch("")
                  }
                }}
                placeholder="Add a condition to compare (2–4 conditions, e.g. Lupus, Multiple sclerosis)..."
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 text-xs text-white"
              />
              <button
                type="button"
                disabled={loadingCompareAdd || !compareSearch.trim() || compareItems.length >= 4}
                onClick={() => {
                  handleAddToCompare({ name: compareSearch.trim() })
                  setCompareSearch("")
                }}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {loadingCompareAdd ? "Loading..." : "+ Add to Compare"}
              </button>
            </div>

            {compareItems.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {compareItems.map((c, idx) => {
                  const loggedCount = c.phenotypes.filter((p) => basketNameSet.has(p.name.toLowerCase())).length
                  return (
                    <div key={c.name} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-indigo-200 font-bold">
                      {idx > 0 && (
                        <button type="button" onClick={() => moveCompareCol(idx, -1)} title="Move column left" className="text-indigo-300 hover:text-white cursor-pointer">
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                      )}
                      <span>{c.name}</span>
                      <span className="text-[10px] text-indigo-300">
                        You have {loggedCount} of {c.phenotypes.length} listed
                      </span>
                      {idx < compareItems.length - 1 && (
                        <button type="button" onClick={() => moveCompareCol(idx, 1)} title="Move column right" className="text-indigo-300 hover:text-white cursor-pointer">
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCompareItems((prev) => prev.filter((x) => x.name !== c.name))}
                        className="text-indigo-300 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {compareItems.length < 2 ? (
            <div className="p-8 rounded-2xl bg-black border border-white/15 text-center text-gray-400">
              Add at least 2 conditions (up to 4) to compare their listed symptoms and MedlinePlus summaries side by side.
            </div>
          ) : (
            <>
              {/* Side-by-side MedlinePlus summaries */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {compareItems.map((c) => (
                  <div key={c.name} className="p-3.5 rounded-2xl bg-black border border-white/15 space-y-1.5">
                    <div className="font-black text-white text-sm">{c.name}</div>
                    <p className="text-gray-300 leading-relaxed line-clamp-5">
                      {c.medlineplus?.summary || "No MedlinePlus summary available."}
                    </p>
                    <div className="text-[10px] text-gray-500">
                      Source: MedlinePlus (NLM/NIH) and Monarch / HPO, retrieved {c.retrievedAt}
                    </div>
                  </div>
                ))}
              </div>

              {/* Symptom frequency comparison table */}
              <div className="rounded-2xl bg-black border border-white/15 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03]">
                      <th className="p-2.5 text-gray-300 font-bold">Symptom / Feature</th>
                      <th className="p-2.5 text-amber-300 font-bold">Logged</th>
                      {compareItems.map((c) => (
                        <th key={c.name} className="p-2.5 text-indigo-300 font-bold">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {compareMatrix.map((row) => (
                      <tr key={row.low} className="hover:bg-white/[0.02]">
                        <td className="p-2.5 font-semibold text-white">{row.display}</td>
                        <td className="p-2.5 text-amber-300 font-bold">{row.hasLogged ? "✓" : ""}</td>
                        {row.perCond.map((tier, idx) => (
                          <td key={idx} className="p-2.5 text-gray-300">
                            {tier}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 4: WATCHLIST                                                     */}
      {/* ===================================================================== */}
      {mode === "watchlist" && (
        <div className="rounded-2xl bg-black border border-white/15 overflow-hidden text-xs">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
            <button
              type="button"
              onClick={() => toggleSec("watchlist")}
              aria-expanded={isSecOpen("watchlist")}
              className="flex items-center gap-2 cursor-pointer text-left"
            >
              {isSecOpen("watchlist") ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
              <h3 className="text-sm font-black text-white">My Conditions Watchlist ({filteredSortedWatchlist.length})</h3>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <HealthTooltip content="Filter your Watchlist by tracking status">
                <select
                  value={watchlistStatusFilter}
                  onChange={(e) => setWatchlistStatusFilter(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-black border border-white/15 text-xs text-white"
                >
                  <option value="all">Status: All</option>
                  {CONDITION_WATCH_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </HealthTooltip>
              <HealthTooltip content="Sort your Watchlist by status, condition name A–Z, or date added">
                <select
                  value={watchlistSort}
                  onChange={(e) => setWatchlistSort(e.target.value as any)}
                  className="px-2 py-1 rounded-lg bg-black border border-white/15 text-xs text-white"
                >
                  <option value="status">Sort: Status</option>
                  <option value="name">Sort: Name A–Z</option>
                  <option value="date">Sort: Date added</option>
                </select>
              </HealthTooltip>
            </div>
          </div>
          {isSecOpen("watchlist") && (
          <div className="p-4 border-t border-white/10 space-y-3">
          {filteredSortedWatchlist.length === 0 ? (
            <p className="text-gray-500 italic">
              No conditions saved yet. Look up a condition and click &ldquo;Add to my watchlist&rdquo; or link it to a Health Issue.
            </p>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10">
              {filteredSortedWatchlist.map((w) => {
                const linkedIss = w.issue_id ? issues.find((i) => i.id === w.issue_id) : null
                return (
                  <div key={w.id} className="p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenCondition({ mondoId: w.mondo_id, name: w.condition_name })}
                        className="font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer text-left"
                      >
                        {w.condition_name} →
                      </button>
                      <div className="flex items-center gap-2">
                        {linkedIss && (
                          <button
                            type="button"
                            onClick={() => onOpenIssue?.(linkedIss.id)}
                            className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-200 text-[10px] font-bold cursor-pointer"
                          >
                            {linkedIss.title}
                          </button>
                        )}
                        <div className="w-40">
                          <SmartSelect
                            fieldKey="condition_watch_status_row"
                            value={w.status}
                            onChange={async (val) => {
                              const upd = await updateConditionWatch(userId, w.id, w.issue_id, {
                                status: val,
                                show_in_visit_mode: val !== "I am curious",
                              })
                              setWatchlist((prev) => prev.map((x) => (x.id === w.id ? upd : x)))
                            }}
                            defaults={CONDITION_WATCH_STATUS_OPTIONS}
                            compact
                          />
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteConditionWatch(userId, w.id, w.issue_id)
                            setWatchlist((prev) => prev.filter((x) => x.id !== w.id))
                          }}
                          className="text-gray-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      defaultValue={w.notes || ""}
                      onBlur={async (e) => {
                        const val = e.target.value.trim()
                        if (val === (w.notes || "")) return
                        const upd = await updateConditionWatch(userId, w.id, w.issue_id, { notes: val || null })
                        setWatchlist((prev) => prev.map((x) => (x.id === w.id ? upd : x)))
                      }}
                      placeholder="Notes..."
                      className="w-full px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white"
                    />
                  </div>
                )
              })}
            </div>
          )}
          </div>
          )}
        </div>
      )}
    </div>
  )
}
