"use client"

import React, { useState, useMemo, useEffect } from "react"
import { BookOpen, ChevronDown, ChevronRight, ExternalLink, Plus, Search } from "lucide-react"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import {
  SS_GLOSSARY,
  SS_HELP_DISCLAIMER,
  SS_WALKTHROUGHS,
  SS_WHAT_HAPPENED_OPTIONS,
} from "@/lib/socialSecurityHelpContent"
import {
  computeBenefitMilestones,
  computeMedicareTimeline,
  formatUsDate,
  type SSPageId,
  type SSProfileData,
} from "@/lib/social-security-types"

// ==================== D1: HELP CENTER ====================
export function HelpCenterPage({
  initialTopicId,
  onNavigatePage,
  onAddTaskFromHelp,
}: {
  initialTopicId?: string
  onNavigatePage: (id: SSPageId) => void
  onAddTaskFromHelp: (title: string) => void
}) {
  const [tab, setTab] = useState<"walkthroughs" | "glossary">("walkthroughs")
  const [search, setSearch] = useState("")
  const [glossarySort, setGlossarySort] = useDevicePref<"az" | "za">("slh_ss_glossary_sort_v1", "az")
  const [openIds, setOpenIds] = useDevicePref<Record<string, boolean>>(
    "slh_ss_help_open_v1",
    initialTopicId ? { [initialTopicId]: true } : { "how-ss-works": true }
  )

  useEffect(() => {
    if (initialTopicId) {
      setTab("walkthroughs")
      setOpenIds((p) => ({ ...p, [initialTopicId]: true }))
    }
  }, [initialTopicId])

  const q = search.trim().toLowerCase()
  const filteredWalkthroughs = useMemo(() => {
    if (!q) return SS_WALKTHROUGHS
    return SS_WALKTHROUGHS.filter(
      (w) =>
        w.title.toLowerCase().includes(q) ||
        w.whatItIs.toLowerCase().includes(q) ||
        w.whyItMatters.toLowerCase().includes(q) ||
        w.keywords.some((k) => k.toLowerCase().includes(q))
    )
  }, [q])

  const filteredGlossary = useMemo(() => {
    const base = !q
      ? SS_GLOSSARY
      : SS_GLOSSARY.filter(
          (g) => g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q)
        )
    return [...base].sort((a, b) =>
      glossarySort === "az" ? a.term.localeCompare(b.term) : b.term.localeCompare(a.term)
    )
  }, [q, glossarySort])

  const allOpen = filteredWalkthroughs.length > 0 && filteredWalkthroughs.every((w) => openIds[w.id])
  const toggleAll = () => {
    const nextVal = !allOpen
    const next: Record<string, boolean> = {}
    filteredWalkthroughs.forEach((w) => (next[w.id] = nextVal))
    setOpenIds(next)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Social Security Help Center</h1>
          <p className="text-xs text-slate-400">{SS_HELP_DISCLAIMER}</p>
        </div>
        <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAll} />
      </div>

      {/* Search + Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search walkthroughs & glossary (e.g. overpayment, COLA, CMS-1763)..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab("walkthroughs")}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
              tab === "walkthroughs" ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-300 border border-slate-700"
            }`}
          >
            Walkthroughs ({SS_WALKTHROUGHS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("glossary")}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
              tab === "glossary" ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-300 border border-slate-700"
            }`}
          >
            Glossary ({SS_GLOSSARY.length})
          </button>
          {tab === "glossary" && (
            <select
              aria-label="Sort glossary"
              value={glossarySort}
              onChange={(e) => setGlossarySort(e.target.value as "az" | "za")}
              className="h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="az">A–Z</option>
              <option value="za">Z–A</option>
            </select>
          )}
        </div>
      </div>

      {/* "What happened?" Chooser */}
      {!q && tab === "walkthroughs" && (
        <div className="p-3.5 rounded-2xl bg-slate-900 border border-blue-500/30 space-y-2">
          <div className="text-xs font-black text-blue-300">What happened? Jump straight to a walkthrough:</div>
          <div className="flex flex-wrap gap-1.5">
            {SS_WHAT_HAPPENED_OPTIONS.map((opt) => (
              <button
                key={opt.topicId}
                type="button"
                onClick={() => {
                  setOpenIds({ [opt.topicId]: true })
                  document.getElementById(`ss-help-${opt.topicId}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
                }}
                className="min-h-[34px] px-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "walkthroughs" ? (
        <div className="space-y-2">
          {filteredWalkthroughs.map((w) => {
            const isOpen = Boolean(openIds[w.id])
            return (
              <div key={w.id} id={`ss-help-${w.id}`} className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setOpenIds((p) => ({ ...p, [w.id]: !p[w.id] }))}
                  className="w-full min-h-[46px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] cursor-pointer"
                >
                  <span className="font-bold text-white">
                    {w.number}. {w.title}
                  </span>
                  {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-800 space-y-2.5 text-slate-200">
                    <div><strong className="text-blue-300">What it is:</strong> {w.whatItIs}</div>
                    <div><strong className="text-blue-300">Why it matters:</strong> {w.whyItMatters}</div>
                    <div>
                      <strong className="text-blue-300">Step-by-step actions:</strong>
                      <ol className="list-decimal list-inside mt-1 space-y-1 text-slate-300">
                        {w.steps.map((s, i) => <li key={i}>{s}</li>)}
                      </ol>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] pt-1">
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800"><strong className="text-slate-400 block">What to keep</strong>{w.whatToKeep}</div>
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800"><strong className="text-slate-400 block">Deadlines</strong>{w.deadlines}</div>
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800"><strong className="text-slate-400 block">Who to contact</strong>{w.whoToContact}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {w.appActions.map((act) => (
                        <button
                          key={act.label}
                          type="button"
                          onClick={() => onNavigatePage(act.pageId)}
                          className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                        >
                          {act.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => onAddTaskFromHelp(`Follow up: ${w.title}`)}
                        className="min-h-[34px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add reminder/task
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Source:{" "}
                        <a href={w.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-400 underline inline-flex items-center gap-0.5">
                          {w.sourceUrl} <ExternalLink className="h-2.5 w-2.5" />
                        </a>{" "}
                        • Verified: {formatUsDate(w.verifiedOn)}
                      </span>
                      <span>{SS_HELP_DISCLAIMER}</span>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filteredGlossary.map((g) => (
            <div key={g.term} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs">
              <div className="font-black text-blue-300 flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 shrink-0" /> {g.term}
              </div>
              <p className="text-slate-200">{g.definition}</p>
              <div className="text-[10px] text-slate-500 flex items-center justify-between gap-2">
                <a href={g.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-400 underline">Official source</a>
                <span>Verified {formatUsDate(g.verifiedOn)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ==================== D1: INFO CARDS ====================
export function InfoCardsPage({
  profile,
  onOpenWalkthrough,
  onNavigatePage,
}: {
  profile: SSProfileData | null
  onOpenWalkthrough: (topicId: string) => void
  onNavigatePage: (id: SSPageId) => void
}) {
  const timeline = useMemo(() => computeMedicareTimeline(profile?.dob || ""), [profile?.dob])
  const milestones = useMemo(() => computeBenefitMilestones(profile?.dob || ""), [profile?.dob])

  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useDevicePref<"az" | "category">("slh_ss_infocards_sort_v1", "category")
  const [openCards, setOpenCards] = useDevicePref<Record<string, boolean>>("slh_ss_infocards_open_v1", {})

  const cards = [
    {
      title: "My Medicare Timeline",
      category: "Medicare",
      body: timeline
        ? `Initial Enrollment Window: ${formatUsDate(timeline.iepStart)} to ${formatUsDate(timeline.iepEnd)}. Automatic-enrollment coverage start: ${formatUsDate(timeline.autoStart)}. Expected card arrival: ~${formatUsDate(timeline.expectedCard)}.`
        : "Enter your DOB in Benefit Summary to see your computed 7-month Medicare window and auto-enrollment start date.",
      topic: "medicare-timeline",
      action: { label: "Open Medicare Decision File", page: "medicare-decision" as SSPageId },
    },
    {
      title: "If You Receive Social Security & a Medicare Card Arrives",
      category: "Medicare",
      body: "Automatic enrollment happens when you receive Social Security at least 4 months before turning 65. To decline Part B, check the refusal box on the back of the card, sign, and return it BEFORE coverage starts. Keeping the card means keeping Part B and its monthly premium deducted from your check.",
      topic: "medicare-timeline",
    },
    {
      title: "If You're Not Receiving Social Security",
      category: "Medicare",
      body: "Nothing is automatic. You are NOT auto-enrolled in Medicare if you are not receiving Social Security; you would only enroll if you actively sign up through SSA during your 7-month window (or later SEP).",
      topic: "medicare-timeline",
    },
    {
      title: "If Medicare Already Started & You Want to End It (CMS-1763)",
      category: "Forms & Refusal",
      body: "Use Form CMS-1763 (mail or fax to your local SSA office). Coverage ends the last day of the month AFTER the month you submit the form. Part A can only be ended if you pay a premium for it; ending Part B also ends premium Part A.",
      topic: "medicare-and-check",
      action: { label: "Open Forms (CMS-1763)", page: "forms" as SSPageId },
    },
    {
      title: "Spouse's Employer Coverage & Later Part B (8-Month SEP)",
      category: "Employer Coverage",
      body: "If covered by a spouse's active employer group plan, you get an 8-month Special Enrollment Period starting when employment OR employer coverage ends (whichever comes first). Note: employer size under 20 can make Medicare primary. Needed later: CMS-40B and CMS-L564.",
      topic: "medicare-and-check",
    },
    {
      title: "Massachusetts Help: SHINE (Free Unbiased Counseling)",
      category: "State Help",
      body: "Massachusetts residents can get free, unbiased Medicare counseling through SHINE via MassOptions at 1-800-243-4636 (mass.gov/shine). Always confirm coverage decisions with SSA or a SHINE counselor.",
      topic: "office-visit",
      action: { label: "Open Contacts", page: "contacts" as SSPageId },
    },
    {
      title: "Social Security Basics for My Birth Year",
      category: "Retirement Benefits",
      body: milestones
        ? `Earliest claim age: 62 (${formatUsDate(milestones.age62)}). Full Retirement Age (${milestones.fraYears} for 1960+): ${formatUsDate(milestones.ageFra)}. Maximum delayed credits at age 70: ${formatUsDate(milestones.age70)}.`
        : "Earliest claim age is 62, Full Retirement Age is 67 (for 1960 or later), and delayed retirement credits grow up to age 70.",
      topic: "when-to-claim",
    },
  ]

  const displayedCards = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? cards.filter((c) => `${c.title} ${c.category} ${c.body}`.toLowerCase().includes(q))
      : cards
    return [...filtered].sort((a, b) =>
      sortBy === "az"
        ? a.title.localeCompare(b.title)
        : a.category.localeCompare(b.category) || a.title.localeCompare(b.title)
    )
  }, [cards, search, sortBy])

  const allExpanded = displayedCards.length > 0 && displayedCards.every((c) => openCards[c.title] !== false)
  const toggleAll = () => {
    const nextVal = !allExpanded
    const map: Record<string, boolean> = {}
    displayedCards.forEach((c) => (map[c.title] = nextVal))
    setOpenCards(map)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Quick Info Cards</h1>
          <p className="text-xs text-slate-400">Verified official summaries (2026-12-03). {SS_HELP_DISCLAIMER}</p>
        </div>
        <CollapseAllToggle allExpanded={allExpanded} onToggle={toggleAll} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search info cards..." className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white" />
        </div>
        <select aria-label="Sort info cards" value={sortBy} onChange={(e) => setSortBy(e.target.value as "az" | "category")} className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
          <option value="category">Sort: Category</option>
          <option value="az">Sort: A–Z</option>
        </select>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {displayedCards.map((c) => {
          const isOpen = openCards[c.title] !== false
          return (
            <div key={c.title} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-3 text-xs">
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setOpenCards((p) => ({ ...p, [c.title]: !isOpen }))}
                  className="w-full flex items-start justify-between gap-2 text-left cursor-pointer"
                >
                  <div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 font-bold mb-1 inline-block">{c.category}</span>
                    <div className="font-black text-white text-sm">{c.title}</div>
                  </div>
                  {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0 mt-1" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0 mt-1" />}
                </button>
                {isOpen && <p className="text-slate-300 leading-relaxed">{c.body}</p>}
              </div>
              {isOpen && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800">
                  <button type="button" onClick={() => onOpenWalkthrough(c.topic)} className="text-blue-400 hover:underline font-bold cursor-pointer">
                    Read full walkthrough →
                  </button>
                  {c.action && (
                    <button type="button" onClick={() => onNavigatePage(c.action!.page)} className="ml-auto px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer">
                      {c.action.label}
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
