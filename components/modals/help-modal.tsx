"use client"

import { useState, useEffect, useMemo } from "react"
import { X, ChevronLeft, ChevronRight, BookOpen, Shield, Heart, Activity, Briefcase, Car, Plane, Target, Settings, HelpCircle, LayoutDashboard, Database, Key, CreditCard, User, Globe, FileText, Film, Smartphone, AlertCircle, Image, Pill, Clock, Sun, RotateCcw, Trash, Lock, DollarSign, Sparkles, Maximize2, Printer, Archive, LayoutGrid, ListTodo, TrendingUp, CheckCircle2, Zap, StickyNote, Pin, Tag, Folder, ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, Search, RefreshCw, Palette, Calendar, Wrench, Home } from "lucide-react"
import Logo from "../logo"
import { HEALTH_HUB_GUIDE_INTRO, HEALTH_HUB_HELP_SECTIONS } from "@/lib/helpContent"
import { resolveHelpTarget, MODULE_HELP_SECTIONS, EXTRA_HELP_ALIASES } from "@/lib/module-registry"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { ChromeExtensionGuide } from "./chrome-extension-guide"

function HealthHubHelpGuide({ initialSectionId }: { initialSectionId?: string | null }) {
    const [searchQuery, setSearchQuery] = useState("")
    const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => ({
        [initialSectionId || HEALTH_HUB_HELP_SECTIONS[0]?.id || "overview-tabs"]: true,
    }))

    useEffect(() => {
        if (!initialSectionId) return
        setOpenIds({ [initialSectionId]: true })
        const timer = window.setTimeout(() => {
            const el = document.getElementById(`help-${initialSectionId}`)
            if (el) el.scrollIntoView({ behavior: "smooth", block: "start" })
        }, 120)
        return () => window.clearTimeout(timer)
    }, [initialSectionId])

    const trimmedQuery = searchQuery.trim().toLowerCase()

    const filteredSections = useMemo(() => {
        if (!trimmedQuery) return HEALTH_HUB_HELP_SECTIONS
        return HEALTH_HUB_HELP_SECTIONS.map((sec) => {
            const secMatches =
                sec.title.toLowerCase().includes(trimmedQuery) ||
                sec.subtitle.toLowerCase().includes(trimmedQuery) ||
                sec.keywords.some((k) => k.toLowerCase().includes(trimmedQuery))

            const matchingSteps = sec.steps.filter(
                (st) =>
                    st.heading.toLowerCase().includes(trimmedQuery) ||
                    st.body.toLowerCase().includes(trimmedQuery)
            )

            if (secMatches) {
                return { ...sec, steps: matchingSteps.length > 0 ? matchingSteps : sec.steps }
            }
            if (matchingSteps.length > 0) {
                return { ...sec, steps: matchingSteps }
            }
            return null
        }).filter(Boolean) as typeof HEALTH_HUB_HELP_SECTIONS
    }, [trimmedQuery])

    const allOpen =
        filteredSections.length > 0 &&
        filteredSections.every((sec) => (trimmedQuery ? true : Boolean(openIds[sec.id])))

    const toggleSection = (id: string) => {
        setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }))
    }

    const handleToggleAll = () => {
        const nextState = !allOpen
        const map: Record<string, boolean> = {}
        HEALTH_HUB_HELP_SECTIONS.forEach((s) => {
            map[s.id] = nextState
        })
        setOpenIds(map)
    }

    const colorMap: Record<string, string> = {
        blue: "border-blue-500/25 bg-blue-500/5 text-blue-300",
        emerald: "border-emerald-500/25 bg-emerald-500/5 text-emerald-300",
        teal: "border-teal-500/25 bg-teal-500/5 text-teal-300",
        rose: "border-rose-500/25 bg-rose-500/5 text-rose-300",
        indigo: "border-indigo-500/25 bg-indigo-500/5 text-indigo-300",
        purple: "border-purple-500/25 bg-purple-500/5 text-purple-300",
        amber: "border-amber-500/25 bg-amber-500/5 text-amber-300",
        cyan: "border-cyan-500/25 bg-cyan-500/5 text-cyan-300",
        slate: "border-white/15 bg-white/[0.03] text-gray-300",
    }

    return (
        <div className="space-y-4">
            <p className="text-sm text-gray-300 leading-relaxed">{HEALTH_HUB_GUIDE_INTRO}</p>

            {/* Search + Expand/Collapse All Toolbar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sticky top-0 z-10 bg-[#141414]/95 backdrop-blur-md py-2">
                <div className="relative flex-1">
                    <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search Health Hub topics (e.g. pill count, categories, PDF, PIN, Visit Mode)..."
                        aria-label="Search Health Hub help guide"
                        className="w-full h-9 pl-9 pr-8 rounded-xl bg-black/40 border border-white/15 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            aria-label="Clear help search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
                {!trimmedQuery && (
                    <HealthTooltip content={allOpen ? "Collapse all guide sections" : "Expand all guide sections"}>
                        <button
                            type="button"
                            onClick={handleToggleAll}
                            className="h-9 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                        >
                            {allOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
                            <span>{allOpen ? "Collapse all" : "Expand all"}</span>
                        </button>
                    </HealthTooltip>
                )}
            </div>

            {filteredSections.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-400 border border-dashed border-white/10 rounded-2xl">
                    No Health Hub help topics matched &ldquo;{searchQuery}&rdquo;. Try another keyword.
                </div>
            ) : (
                <div className="space-y-2.5">
                    {filteredSections.map((sec) => {
                        const isOpen = trimmedQuery ? true : Boolean(openIds[sec.id])
                        const accentCls = colorMap[sec.badgeColor] || colorMap.slate
                        return (
                            <div
                                key={sec.id}
                                id={`help-${sec.id}`}
                                className={`rounded-2xl border transition-colors overflow-hidden ${accentCls}`}
                            >
                                <button
                                    type="button"
                                    onClick={() => toggleSection(sec.id)}
                                    aria-expanded={isOpen}
                                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                                >
                                    <div className="min-w-0">
                                        <h4 className="text-sm font-bold text-white leading-snug">{sec.title}</h4>
                                        <p className="text-xs text-gray-400 mt-0.5">{sec.subtitle}</p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/30 text-gray-300 border border-white/10">
                                            {sec.steps.length} {sec.steps.length === 1 ? "topic" : "topics"}
                                        </span>
                                        {isOpen ? (
                                            <ChevronUp className="h-4 w-4 text-gray-300" />
                                        ) : (
                                            <ChevronDown className="h-4 w-4 text-gray-400" />
                                        )}
                                    </div>
                                </button>

                                {isOpen && (
                                    <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-2.5 bg-black/25">
                                        {sec.steps.map((step, sIdx) => (
                                            <div key={sIdx} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-1">
                                                <div className="text-xs font-bold text-white">{step.heading}</div>
                                                <p className="text-xs text-gray-300 leading-relaxed">{step.body}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

interface HelpPage {
    id: string
    title: string
    icon: any
    content: React.ReactNode
}

// Derived from the authoritative module registry + aliases (kept as export for backwards compatibility)
export const HELP_MAP: Record<string, string> = {
    ...MODULE_HELP_SECTIONS,
    ...EXTRA_HELP_ALIASES,
}

const HELP_PAGES: HelpPage[] = [
    {
        id: "memories",
        title: "Memories (Private)",
        icon: Film,
        content: (
            <div className="space-y-4">
                <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 space-y-1.5">
                    <h4 className="font-bold text-cyan-300 text-xs uppercase tracking-wider">Private Family Videos &amp; Albums</h4>
                    <p className="text-xs text-gray-300">Admin-only gallery for Google Drive videos, Google Photos album links, and YouTube videos. Zero video or image bytes pass through Supabase or Netlify — playback loads directly from Google only when you tap an item.</p>
                </div>
                <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider">Views &amp; Bulk Import</h4>
                    <p className="text-xs text-gray-300">Switch between <strong>Showcase</strong>, <strong>Playlists &amp; Albums</strong>, <strong>Timeline</strong>, and <strong>Slideshow</strong> (with auto-advance, shuffle, loop, keyboard controls, and reduced-motion support). Paste links in bulk (<code>URL | Title</code>) or import CSV in one batched save.</p>
                </div>
            </div>
        ),
    },
    {
        id: "paintings",
        title: "Paintings Gallery",
        icon: Palette,
        content: (
            <div className="space-y-4">
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
                    <h4 className="font-bold text-amber-300 text-xs uppercase tracking-wider">YouTube Painting Showcase</h4>
                    <p className="text-xs text-gray-300">Browse paintings with thumbnails from <code>i.ytimg.com</code> and privacy-enhanced <code>youtube-nocookie.com</code> playback that loads only when tapped. New family/friend users default to <strong>View only</strong> (watch, search, favorite, slideshow, showcase).</p>
                </div>
                <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider">Importing &amp; Playlists</h4>
                    <p className="text-xs text-gray-300">Admins can paste hundreds of YouTube URLs/IDs, import YouTube Studio / Google Takeout CSVs, embed full YouTube playlists, or tap <strong>Fetch titles</strong> (keyless oEmbed, max 5 at a time).</p>
                </div>
            </div>
        ),
    },
    {
        id: "dashboard-insights",
        title: "Dashboard Insights & Settings",
        icon: LayoutDashboard,
        content: (
            <div className="space-y-4">
                <div id="help-insights-overview" className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 space-y-1.5">
                    <h4 className="font-bold text-indigo-300 text-xs uppercase tracking-wider">Insights Overview</h4>
                    <p className="text-xs text-gray-300">Insights widgets summarize your apps using tiny local snapshots saved whenever you open an app (zero extra Supabase queries on Dashboard open). If a widget says <em>not loaded yet</em>, open that app once so its summary snapshot is written.</p>
                </div>
                <div id="help-insights-add-widget" className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 space-y-1.5">
                    <h4 className="font-bold text-blue-300 text-xs uppercase tracking-wider">Add a Widget Step by Step</h4>
                    <p className="text-xs text-gray-300">Tap <strong>Add widget</strong>, pick (1) Source app, (2) Metric, (3) Chart/Display style, (4) Time range, and optional title. Example: <em>Subscriptions → Spend by category → Donut → 30 days</em>.</p>
                </div>
                <div id="help-insights-edit" className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
                    <h4 className="font-bold text-amber-300 text-xs uppercase tracking-wider">Edit, Reorder, Resize &amp; Remove</h4>
                    <p className="text-xs text-gray-300">Tap <strong>Edit insights</strong> to show arrows (reorder), size pill (<em>small → wide → tall</em>), and delete buttons on each widget. Tap <strong>Done</strong> when finished.</p>
                </div>
                <div id="help-insights-styles" className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 space-y-1.5">
                    <h4 className="font-bold text-cyan-300 text-xs uppercase tracking-wider">Chart Styles &amp; When to Use Each</h4>
                    <p className="text-xs text-gray-300"><strong>Number</strong> for totals, <strong>Progress</strong> for % or goals, <strong>List/Table</strong> for due items, <strong>Bar</strong> for comparing categories, <strong>Donut</strong> for shares of a whole, and <strong>Badges</strong> for status counts.</p>
                </div>
                <div id="help-insights-privacy" className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-1.5">
                    <h4 className="font-bold text-rose-300 text-xs uppercase tracking-wider">Privacy Levels</h4>
                    <p className="text-xs text-gray-300">Each app can be set to <strong>Show values</strong>, <strong>Counts only</strong>, or <strong>Hidden</strong>. Global <strong>Hide Details</strong> always hides sensitive health and finance values. Secret values (passwords, card numbers, Wi-Fi codes) are never available in Insights.</p>
                </div>
                <div id="help-insights-snapshots" className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1.5">
                    <h4 className="font-bold text-emerald-300 text-xs uppercase tracking-wider">Snapshots &amp; Data Status</h4>
                    <p className="text-xs text-gray-300">Each widget shows its data status (<em>as of 5m ago</em> or <em>not loaded yet</em>). Snapshots stay under 5 KB locally and keep Supabase egress near zero.</p>
                </div>
                <div id="help-insights-per-app" className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider">Per-App Options</h4>
                    <p className="text-xs text-gray-300">In <strong>Dashboard Settings → Insights</strong>, expand any app row to toggle individual metrics on/off, set privacy, or check its last snapshot timestamp. Use search and category filters to find apps quickly.</p>
                </div>
                <div id="help-insights-layouts" className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20 space-y-1.5">
                    <h4 className="font-bold text-purple-300 text-xs uppercase tracking-wider">Layouts &amp; Presets</h4>
                    <p className="text-xs text-gray-300">Export or import your widget layout as a tiny JSON file (layout only — zero personal data). Presets include <em>Morning check-in</em>, <em>Money</em>, and <em>Health overview</em>.</p>
                </div>
                <div id="help-coming-up" className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1.5">
                    <h4 className="font-bold text-emerald-300 text-xs uppercase tracking-wider">Coming up Settings</h4>
                    <p className="text-xs text-gray-300">Customize your rolling window (default 14 days, up to 12 months), presets (<em>This week</em>, <em>This month</em>), sources, max rows, 48h amber highlight, and auto-expand ladder.</p>
                </div>
                <div id="help-dashboard-favorites" className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
                    <h4 className="font-bold text-amber-300 text-xs uppercase tracking-wider">Dashboard Favorites</h4>
                    <p className="text-xs text-gray-300">Pin your favorite apps and sub-pages to the sticky icon bar at the top of the Dashboard.</p>
                </div>
                <div id="help-dashboard-display" className="p-4 rounded-xl bg-slate-800/70 border border-white/10 space-y-1.5">
                    <h4 className="font-bold text-slate-200 text-xs uppercase tracking-wider">Display &amp; Behavior</h4>
                    <p className="text-xs text-gray-300">Adjust card collapse behavior, layout density, and dashboard appearance.</p>
                </div>
                <div id="help-dashboard-privacy" className="p-4 rounded-xl bg-slate-800/70 border border-white/10 space-y-1.5">
                    <h4 className="font-bold text-slate-200 text-xs uppercase tracking-wider">Dashboard Privacy</h4>
                    <p className="text-xs text-gray-300">Control global <strong>Hide Details</strong> so sensitive health, medication, and financial counts stay private when viewing the Dashboard in public.</p>
                </div>
            </div>
        ),
    },
    {
        id: "home-automation",
        title: "Home Automation",
        icon: Home,
        content: (
            <div className="space-y-5">
                <p className="text-base text-gray-300 leading-relaxed">
                    Smart devices, scenes, home reminders and house info. SLH opens each device&apos;s own Android app (it does not control devices directly) and keeps Home Info text-only for minimal Supabase egress.
                </p>

                <div id="help-home-devices" className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
                    <h4 className="font-bold text-amber-300 text-xs uppercase tracking-wider">Devices</h4>
                    <p className="text-xs text-gray-300">Save smart device names, rooms, icons, optional Android package names (Play Store URL after <code>id=</code>), web links, and warranty end dates. On Android, <strong>Open app</strong> uses an intent link with Play Store fallback; on PC/iPhone it reminds you to use your Android phone.</p>
                </div>

                <div id="help-home-scenes" className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1.5">
                    <h4 className="font-bold text-emerald-300 text-xs uppercase tracking-wider">Scenes</h4>
                    <p className="text-xs text-gray-300">Tap-through checklists (e.g. Bedtime, Leaving home) that can link to SLH pages like Pill Box or Meds. Checkmarks reset every run and never store or count medication data.</p>
                </div>

                <div id="help-home-maintenance" className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 space-y-1.5">
                    <h4 className="font-bold text-cyan-300 text-xs uppercase tracking-wider">Maintenance (Care)</h4>
                    <p className="text-xs text-gray-300">Track repeating home tasks (furnace filter, smoke detectors, water heater, gutters, HVAC). <strong>Mark done</strong> sets last-done to today and advances the next due date. Overdue items show in red, due within 14 days in amber, and due items feed the Dashboard <strong>Today</strong> and <strong>Coming up</strong> lists (never Google Calendar).</p>
                </div>

                <div id="help-home-info" className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 space-y-1.5">
                    <h4 className="font-bold text-blue-300 text-xs uppercase tracking-wider">Home Info (Text-Only + Smart Paste)</h4>
                    <ul className="list-disc pl-5 text-xs text-gray-300 space-y-1">
                        <li><strong>Text only keeps Supabase egress very low:</strong> no photo or PDF uploads. Save manufacturer manual links instead of pasting whole manuals. Notes are capped at 10,000 characters.</li>
                        <li><strong>Smart Paste &amp; Import:</strong> Paste text or import local <code>.txt</code>/<code>.md</code>/<code>.csv</code>/<code>.json</code> files (max 20 KB, parsed on-device). Review and edit every detected field before clicking <strong>Confirm &amp; Save</strong>.</li>
                        <li><strong>Secrets:</strong> Wi-Fi passwords are extracted out of raw paste text, masked by default, revealed for 60 seconds, and excluded from <strong>Print binder</strong>.</li>
                        <li><strong>Sections:</strong> Appliances, Wi-Fi (with on-device QR payload), Breaker Panel, Paint &amp; Finishes (color picker), Who to Call, and Manuals &amp; Links — each with its own <strong>?</strong> guide.</li>
                    </ul>
                </div>
                <div id="help-home-ha" className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20 space-y-1.5">
                    <h4 className="font-bold text-purple-300 text-xs uppercase tracking-wider">Home Assistant (Direct WebSocket)</h4>
                    <p className="text-xs text-gray-300">Connects straight from your browser to your Home Assistant server over HTTPS/WSS using a Long-Lived Access Token stored only in this device&apos;s localStorage. Zero Supabase egress, zero polling, closes when the tab is hidden. Includes domain-aware tiles (lights, fans, switches, climate, locks/garage with confirmation, media, tap-only cameras, sensors, scenes, weather) and full-screen <strong>Tablet mode</strong> with Wake Lock and night dim.</p>
                </div>
            </div>
        ),
    },
    {
        id: "todo",
        title: "ToDo",
        icon: CheckCircle2,
        content: (
            <div className="space-y-5">
                <p className="text-base text-gray-300 leading-relaxed">
                    ToDo is your private task manager under Quick Tools. Organize tasks into custom lists and tags, set due dates, reminders, and recurring schedules, and see due tasks right inside the SLH Calendar.
                </p>
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-2">
                    <h4 className="font-bold text-emerald-300 text-xs uppercase tracking-wider">Views, Lists &amp; Quick Add</h4>
                    <ul className="list-disc pl-5 text-xs text-gray-300 space-y-1">
                        <li><strong>Smart Views:</strong> Switch between <strong>Today</strong> (due today + overdue), <strong>Upcoming</strong>, <strong>Overdue</strong>, <strong>All Open</strong>, <strong>Starred</strong>, <strong>Completed</strong>, and <strong>Trash</strong> (30-day restore).</li>
                        <li><strong>Quick Add:</strong> Type a task at the top of any view, optionally pick a due date and priority, and press <strong>Enter</strong>. Click any task to add notes, due time, subtasks, tags, recurrence, or a reminder.</li>
                        <li><strong>Lists &amp; Tags:</strong> Create, rename, or delete lists and tags anytime. Deleting a list moves its tasks to <strong>Inbox</strong> (never deletes tasks); deleting a tag removes only the tag.</li>
                    </ul>
                </div>
                <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-2">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider">Power Features &amp; Integrations</h4>
                    <ul className="list-disc pl-5 text-xs text-gray-300 space-y-1">
                        <li><strong>Search, Sort &amp; Filters:</strong> Search titles, notes, subtasks, and tags instantly. Sort manually (drag <code>⋮⋮</code> handles to reorder), by due date, priority, title, or recently added. Filter by priority, tag, due date, or recurring.</li>
                        <li><strong>Bulk Actions &amp; Undo:</strong> Select multiple tasks to complete, star, move to a list, or move to Trash. Completing or deleting a task shows an <strong>Undo</strong> button in the toast.</li>
                        <li><strong>Recurring &amp; Reminders:</strong> Completing a recurring task automatically schedules the next due date with unchecked subtasks. Click <strong>Enable Reminders</strong> to allow browser notifications alongside in-app reminder toasts.</li>
                        <li><strong>Calendar &amp; Sticky Notes:</strong> Tasks with due dates appear automatically on the SLH <strong>Calendar</strong> (with a <strong>To-Do</strong> shortcut button), and every dated task has a <strong>View on Calendar</strong> button. Sticky Notes created while in ToDo are filed under <strong>From ToDo</strong>.</li>
                    </ul>
                </div>
                <div id="help-todo-google-tasks" className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/25 space-y-2 scroll-mt-6">
                    <h4 className="font-bold text-indigo-300 text-xs uppercase tracking-wider">Google Tasks Sync (Opt-In, Per User)</h4>
                    <ul className="list-disc pl-5 text-xs text-gray-300 space-y-1">
                        <li><strong>Separate permission:</strong> Tap <strong>Sync with Google Tasks</strong> in the To-Do header to request only Google Tasks access (separate from Calendar). Disconnect revokes only Tasks access.</li>
                        <li><strong>List mapping &amp; direction:</strong> Map each SLH list to a Google Task list (or let SLH create a matching list), and choose <strong>Two-way</strong>, <strong>Google to SLH only</strong>, or <strong>SLH to Google only</strong>.</li>
                        <li><strong>No background polling:</strong> Syncs only when you tap <strong>Sync now</strong>, on To-Do open (at most once every 10 minutes), or right after saving a synced task.</li>
                        <li><strong>Google limits &amp; privacy:</strong> Google due dates are date-only (SLH keeps your due time on the same day). Priorities, tags, and reminders stay in SLH, subtasks map to Google child tasks, and medications/Pill Box items are never synced.</li>
                    </ul>
                </div>
            </div>
        ),
    },
    {
        id: "contacts",
        title: "Contacts",
        icon: User,
        content: (
            <div className="space-y-5">
                <p className="text-base text-gray-300 leading-relaxed">
                    Contacts is your private, per-user address book under Quick Tools. Every contact belongs strictly to your account — no Google API or external sync is used.
                </p>

                <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 space-y-2">
                    <h4 className="font-bold text-cyan-300 text-xs uppercase tracking-wider">Key Features</h4>
                    <ul className="list-disc pl-5 text-xs text-gray-300 space-y-1">
                        <li><strong>Views &amp; Navigation:</strong> Switch between <strong>Cards</strong>, <strong>Compact</strong>, and <strong>Table</strong> views (your choice is remembered). The search, filter, sort, and view bar stays pinned at the top while scrolling. On name or company sorts, tap or drag the right-edge <strong>A–Z bar</strong> to jump across all pages.</li>
                        <li><strong>Search, Sort &amp; Filters:</strong> Search every field across all contacts. Sort by first name (A–Z / Z–A), last name (A–Z / Z–A), company, category, recently added, recently updated, or oldest. Filter by type, category, favorites, has phone/email/address/birthday, or uncategorized, and reset anytime with <strong>Clear filters</strong>.</li>
                        <li><strong>Quick Actions &amp; Details:</strong> Tap to call, text (SMS), email, open an address in maps, or print a single contact or your current list. Supports birthdays with or without a year, compressed ~5 KB thumbnails, custom fields, and multi-line notes.</li>
                        <li><strong>Categories, Duplicates &amp; 30-Day Trash:</strong> Deleting a category never deletes contacts. <strong>Duplicates</strong> previews every merge before confirming and moves extra copies to <strong>Trash</strong> for 30 days.</li>
                    </ul>
                </div>

                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-3">
                    <h4 className="font-bold text-emerald-300 text-xs uppercase tracking-wider">Step 1: Export from Google Contacts (or Gmail)</h4>
                    <ol className="list-decimal pl-5 text-xs text-gray-300 space-y-1.5">
                        <li><strong>Open Google Contacts:</strong> Go to <span className="text-cyan-300">contacts.google.com</span> — or from <strong>Gmail</strong>, click the <strong>Google Apps</strong> grid icon (9 dots, top-right) and choose <strong>Contacts</strong>.</li>
                        <li><strong>Choose what to export:</strong> For all contacts, leave everything unselected and click <strong>Export</strong> in the left menu. For specific contacts, check their boxes, click <strong>More actions (⋮)</strong> at the top, then click <strong>Export</strong>. For one label, open that label in the left sidebar and click <strong>Export</strong>.</li>
                        <li><strong>Pick a format:</strong> Choose <strong>Google CSV</strong> (recommended — keeps Google labels as SLH categories and starred contacts as favorites). As an alternative, choose <strong>vCard (for iOS Contacts / .vcf)</strong>.</li>
                        <li>Click <strong>Export</strong> to save the file to your computer&apos;s Downloads folder.</li>
                    </ol>
                </div>

                <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider">Step 2: Import into SLH (Add New Only, Preview &amp; Undo)</h4>
                    <ol className="list-decimal pl-5 text-xs text-gray-300 space-y-1.5">
                        <li>In Contacts, click <strong>Import / Export</strong> → <strong>Import</strong> → <strong>Choose file</strong>, and pick your downloaded <code>.csv</code>, <code>.vcf</code>, or <code>.json</code> file.</li>
                        <li><strong>Add new contacts only (default when you already have contacts):</strong> Never edits existing contacts. SLH checks all contacts (including Trash) using phones (digits only, ignoring +1), emails (any case), and names, and removes duplicates within the file.</li>
                        <li><strong>Review the counts:</strong> <strong>New</strong> rows are added automatically; <strong>Already have</strong> rows are skipped; <strong>Review</strong> rows (partial matches like same name with different phone/email, or same phone/email with a different name) start unchecked so you choose <strong>Add</strong> or <strong>Skip</strong>. Switch to <strong>Standard (Merge/Skip)</strong> if you want to merge into existing contacts.</li>
                        <li>Click <strong>Add new contacts</strong> (or <strong>Import</strong>) to finish. To reverse any import later, open <strong>Import / Export → Import → Recent Imports</strong> and click <strong>Undo</strong>.</li>
                    </ol>
                </div>
            </div>
        ),
    },
    {
        id: "sticky-notes",
        title: "Sticky Notes",
        icon: StickyNote,
        content: (
            <div className="space-y-6">
                <p className="text-lg text-gray-300 leading-relaxed">
                    Sticky Notes is your personal digital corkboard — a highly interactive workspace for capturing thoughts, tasks, ideas, and reminders as colorful sticky notes, organized into folders and labels.
                </p>

                {/* What Is It */}
                <div className="p-5 rounded-2xl bg-yellow-500/10 border border-yellow-500/20">
                    <h4 className="font-black text-yellow-400 text-xs uppercase tracking-widest mb-3 flex items-center gap-2">
                        <StickyNote className="h-4 w-4" /> What Are Sticky Notes?
                    </h4>
                    <p className="text-xs text-gray-400 leading-relaxed">
                        Each "sticky" is a richly formatted note card displayed on a virtual board. You can colorize them, pin important ones to the top,
                        tag and organize them into notebooks and labels, embed images directly into the note content,
                        and even turn any note into a live checklist. Everything syncs instantly to your private Supabase database so your notes are always available across devices.
                    </p>
                </div>

                {/* Core Concepts */}
                <div className="space-y-4">
                    <h4 className="font-black text-white text-xs uppercase tracking-widest flex items-center gap-2">
                        <Folder className="h-4 w-4 text-blue-400" /> Organization System
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/15">
                            <div className="font-black text-blue-400 text-[10px] uppercase tracking-widest mb-2 flex items-center gap-1"><Folder className="h-3 w-3" /> Notebooks (Folders)</div>
                            <p className="text-[11px] text-gray-400">Top-level groupings for your notes. Create separate notebooks for Work, Personal, Shopping, Projects, etc. Click a notebook in the sidebar to filter to only its notes.</p>
                        </div>
                        <div className="p-4 rounded-xl bg-purple-500/5 border border-purple-500/15">
                            <div className="font-black text-purple-400 text-[10px] uppercase tracking-widest mb-2 flex items-center gap-1"><FileText className="h-3 w-3" /> Sections (Labels)</div>
                            <p className="text-[11px] text-gray-400">Sublabels within notebooks. For example, the "Work" notebook might have sections: "Meetings," "Ideas," "Action Items." A note can belong to multiple labels at once.</p>
                        </div>
                        <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
                            <div className="font-black text-emerald-400 text-[10px] uppercase tracking-widest mb-2 flex items-center gap-1"><StickyNote className="h-3 w-3" /> Notes (Stickies)</div>
                            <p className="text-[11px] text-gray-400">The actual cards on the board. Each note has a title, rich text content, color, and optional tags/labels. Notes can be pinned, locked, or sent to the Secure Notes vault.</p>
                        </div>
                    </div>
                </div>

                {/* Creating & Editing */}
                <div className="p-5 rounded-2xl bg-white/5 border border-white/10">
                    <h4 className="font-black text-white text-xs uppercase tracking-widest mb-4 flex items-center gap-2">
                        <HelpCircle className="h-4 w-4 text-yellow-400" /> How To Use Sticky Notes
                    </h4>
                    <div className="space-y-4">
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">01</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Creating a New Sticky</h5>
                                <p className="text-[10px] text-gray-500">Click the <strong className="text-yellow-400">+ New Sticky</strong> button in the top right corner. A note editor will open where you can type a title and body content. Hit <strong>Save</strong> to drop it on the board. You can also click the camera icon to paste or upload an image directly into the note.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">02</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Editing a Sticky</h5>
                                <p className="text-[10px] text-gray-500">Hover over any sticky to reveal the action toolbar. Click the <strong>✏️ Edit</strong> icon (or the pencil) to open the full note editor for that card. Changes are saved automatically to the cloud when you click Save.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">03</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Changing Colors</h5>
                                <p className="text-[10px] text-gray-500">Hover the sticky, then click the <strong>🎨 Palette</strong> icon in the toolbar. Choose from 23 available colors. The sticky instantly re-renders in the selected color across all devices.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">04</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Drag & Drop Reordering</h5>
                                <p className="text-[10px] text-gray-500">Grab the <strong>⠿ drag handle</strong> in the top-left corner of any sticky and drag it to a new position on the board. Your custom order is saved locally so it persists between sessions.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">05</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Pinning Important Notes</h5>
                                <p className="text-[10px] text-gray-500">Click the <strong>📌 Pin</strong> icon to lock a note to the very top of the board. Pinned stickies always appear before unpinned ones regardless of sort order. Click again to unpin.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">06</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Managing Labels</h5>
                                <p className="text-[10px] text-gray-500">Click <strong>Change labels</strong> in the sticky card dropdown menu (or within the editor) to quickly assign or create label tags. The sidebar categories are fully functioning as Labels. You can filter the board by selecting any Label from the left panel.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">07</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Checkbox / Live Lists</h5>
                                <p className="text-[10px] text-gray-500">Enable checklist items by prepending status icons (⬜, ✅, ⏳, ❌) to lines. In the editor, a click-to-toggle dropdown trigger will align perfectly over the emoji in the text to prevent duplication. Select the status of each item cleanly without layout shifting.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">08</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Set a Reminder</h5>
                                <p className="text-[10px] text-gray-500">Click the <strong>🔔 Reminder</strong> icon in the editor toolbar. You can select standard presets (Later today, Tomorrow, Next week) or configure a custom date, time, and repetition rule (Daily, Weekly, Monthly, etc.). Reminders show a visual badge on the card and send you a notification when they trigger.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">09</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Send to Secure Notes</h5>
                                <p className="text-[10px] text-gray-500">Any sticky can be "promoted" to your encrypted Secure Notes vault. Use the <strong>↑ Send to Notes</strong> action from the sticky's overflow menu. This removes the sticky tag and moves it into the private notes area.</p>
                            </div>
                        </div>
                        <div className="flex gap-4">
                            <span className="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-[10px] font-black text-zinc-900 font-mono">10</span>
                            <div>
                                <h5 className="text-[11px] font-bold text-gray-200">Safe Deletion Warnings</h5>
                                <p className="text-[10px] text-gray-500">To prevent accidental data loss, deleting notebook folders or submenu labels requires a double-confirmation prompt before they are permanently deleted from the system.</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Sidebar & Filtering */}
                <div className="p-5 rounded-2xl bg-blue-500/5 border border-blue-500/15">
                    <h4 className="font-black text-blue-400 text-xs uppercase tracking-widest mb-3 flex items-center gap-2">
                        <Search className="h-4 w-4" /> Sidebar, Search & Filtering
                    </h4>
                    <div className="space-y-3 text-[11px] text-gray-400">
                        <p><strong className="text-white">📂 Categories Sidebar:</strong> Click the panel icon in the header to toggle the left sidebar. It lists all your notebooks and sections. Click any notebook to see only its stickies. Click a section name to narrow further to just that label.</p>
                        <p><strong className="text-white">🔍 Search Bar:</strong> The search bar (top of main area) filters stickies in real-time as you type. It searches both the title and body content of every note simultaneously.</p>
                        <p><strong className="text-white">📅 Date Filter:</strong> Use the date dropdown to show only stickies created or updated Today, This Week, This Month, This Year, or All Time.</p>
                        <p><strong className="text-white">🔢 Sort By:</strong> Sort stickies by Manual (drag) order, or by Created/Updated date ascending or descending.</p>
                        <p><strong className="text-white">👁 Visibility Settings:</strong> The sliders icon opens Visibility Settings. Toggle entire notebooks or individual sections on/off. Hidden notebooks won't appear on the board even if they contain notes.</p>
                    </div>
                </div>

                {/* Settings Reference */}
                <div className="p-5 rounded-2xl bg-zinc-800/50 border border-zinc-700/50">
                    <h4 className="font-black text-white text-xs uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Settings className="h-4 w-4 text-zinc-400" /> Settings Reference
                    </h4>
                    <div className="space-y-3">
                        {[
                            { label: 'Enable Animations', desc: 'Enables smooth fade, zoom, or bounce effects when notes are created, edited, moved, or deleted. You can choose from 6 different animation styles in the dropdown below this toggle.' },
                            { label: 'List View Mode', desc: 'Switches the board from a card grid to a compact vertical list view. Ideal for text-heavy notes where you want to scan many entries quickly.' },
                            { label: 'Masonry Layout', desc: 'In Grid mode, enables Pinterest-style masonry packing so notes of different heights stack tightly without uniform row gaps. Disabled by default.' },
                            { label: 'Show Tags', desc: 'Displays your label chips (colored tags) at the bottom of each sticky card. Turn off to get a cleaner, more minimal look on the board.' },
                            { label: 'Isolate Stickies', desc: 'When ON, the board ONLY shows notes that carry the __sticky-notes__ system tag. Notes created elsewhere (e.g., Secure Notes) won\'t appear. When OFF, any note in your database can appear.' },
                            { label: 'Match Interior Color', desc: 'When enabled, the inside of the note editor matches the outside card color when you open it for editing — giving a cohesive, immersive feel.' },
                            { label: 'Show Toolbar', desc: 'Controls whether the quick-action icon row (Edit, Color, Pin, Delete…) appears on hover. Disable for a cleaner board; you can still access actions via the ⋮ overflow menu.' },
                            { label: 'Dark Theme Board', desc: 'Switches the board background from the signature warm brown corkboard texture to a sleek dark/pitch-black surface. Ideal for low-light environments.' },
                        ].map(item => (
                            <div key={item.label} className="flex gap-3 items-start">
                                <div className="w-2 h-2 rounded-full bg-yellow-500 mt-1.5 shrink-0" />
                                <div>
                                    <span className="text-[11px] font-bold text-white">{item.label}: </span>
                                    <span className="text-[11px] text-gray-400">{item.desc}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Sync */}
                <div className="p-5 rounded-2xl bg-emerald-500/5 border border-emerald-500/15">
                    <h4 className="font-black text-emerald-400 text-xs uppercase tracking-widest mb-2 flex items-center gap-2">
                        <RefreshCw className="h-4 w-4" /> Cloud Sync
                    </h4>
                    <p className="text-[11px] text-gray-400 leading-relaxed">
                        All stickies are synced to your private Supabase account in real-time. Row Level Security (RLS) ensures only your account can ever read or write your notes.
                        The <strong className="text-white">🔄 Sync</strong> button in the toolbar forces a fresh pull from the server — use it if you suspect a note is missing or you want to see edits made on another device.
                        Note display order is saved locally in your browser, so it remains consistent on each device independently.
                    </p>
                </div>

                {/* Tips */}
                <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/15 text-[10px] text-gray-500 italic">
                    💡 <strong className="text-amber-400">Pro Tip:</strong> Use the <strong>Duplicate</strong> action (from the ⋮ menu) to quickly clone a sticky template — great for repeating to-do lists or weekly check-ins. Combine with <strong>Pin</strong> to keep your weekly template permanently at the top.
                </div>
            </div>
        )
    },
    {
        id: "intro",
        title: "Welcome to Secure Life Hub",
        icon: BookOpen,
        content: (
            <div className="space-y-4">
                <p className="text-lg text-gray-300 leading-relaxed">
                    Secure Life Hub is your all-in-one private ecosystem for managing every aspect of your life—from digital security to physical health and business assets.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                    <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                        <h4 className="font-bold text-blue-400 mb-2 flex items-center gap-2"><Shield className="h-4 w-4" /> Privacy First</h4>
                        <p className="text-sm text-gray-400">All your data is encrypted and stored securely in your private vault. We never see your secrets.</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                        <h4 className="font-bold text-purple-400 mb-2 flex items-center gap-2"><LayoutGrid className="h-4 w-4" /> Strategic View</h4>
                        <p className="text-sm text-gray-400">Toggle between the Grid View for task execution and the Life Wheel for strategic equilibrium analysis.</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white/5 border border-white/10 md:col-span-2">
                        <h4 className="font-bold text-amber-300 mb-2 flex items-center gap-2"><Pin className="h-4 w-4" /> Favorites Bar &amp; Dashboard Settings</h4>
                        <p className="text-sm text-gray-400">
                            Star any app tile to pin it to the top <strong>Favorites</strong> bar. Open <strong>Dashboard Layout &amp; Privacy Settings</strong> from either the Favorites gear (⚙️) or the full <strong>Settings</strong> page (both show the same live colored module icons and preview) to drag-and-drop or reorder favorites, add/remove favorites, reset order, or switch between <strong>Auto</strong>, <strong>Compact (icons only)</strong>, and <strong>Icons and names</strong>.
                        </p>
                    </div>
                </div>

                <div className="mt-12 p-8 rounded-[3rem] bg-indigo-500/5 border border-indigo-500/10">
                    <h4 className="text-xl font-black italic tracking-tighter text-white uppercase mb-4 flex items-center gap-3">
                         <Activity className="h-6 w-6 text-indigo-400" /> Life Wheel Equilibrium
                    </h4>
                    <p className="text-sm text-gray-400 leading-relaxed mb-6">
                        The <strong>Life Wheel</strong> is a radar-based diagnostic tool that aggregates data from across your entire hub to visualize your personal balance.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="space-y-2">
                             <div className="font-black text-indigo-400 uppercase tracking-widest">Calculated Vectors:</div>
                             <ul className="space-y-1 text-gray-500 list-disc pl-4">
                                <li><strong>Health:</strong> Vitals consistency & sleep trends.</li>
                                <li><strong>Wealth:</strong> Asset growth vs. subscription creep.</li>
                                <li><strong>Growth:</strong> Habit stability & goal completion.</li>
                                <li><strong>Spirit:</strong> Mood indicators & journal frequency.</li>
                             </ul>
                        </div>
                        <div className="p-4 bg-black/20 rounded-2xl border border-white/5 italic text-gray-500">
                            "Imbalance in one area often leads to friction in others. Use the Personal Equilibrium chart to identify where your energy is leaking."
                        </div>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "pulse-personalizer",
        title: "Personalize Your Pulse",
        icon: Target,
        content: (
            <div className="space-y-6">
                <p className="text-lg text-gray-300 leading-relaxed">
                    The Pulse Personalizer allows you to choose exactly which metrics and analytics you want to see at a glance on your dashboard.
                </p>
                <div className="space-y-4">
                    <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/10">
                        <h4 className="font-bold text-blue-400 mb-2 flex items-center gap-2">How it Works</h4>
                        <p className="text-sm text-gray-400">
                            Click on any category (Security, Finance, Health, etc.) to see available pulses. Toggle them on or off to pin or unpin them from your dashboard "Life Pulse" bar.
                        </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-purple-500/5 border border-purple-500/10">
                        <h4 className="font-bold text-purple-400 mb-2 flex items-center gap-2">Available Pulses</h4>
                        <ul className="text-xs text-gray-400 space-y-2 list-disc pl-4">
                            <li><strong>Security Score:</strong> Live health of your password vault.</li>
                            <li><strong>Net Worth:</strong> Total value of all assets tracked in the Assets hub.</li>
                            <li><strong>Health Vitals:</strong> Quick look at your latest biological measurements.</li>
                            <li><strong>Subscription Burn:</strong> Monthly recurring costs for digital services.</li>
                            <li><strong>Travel Hub:</strong> Quick access to your next itineraries and plans.</li>
                        </ul>
                    </div>
                    <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/10 text-xs text-gray-400 italic">
                        Note: Your preferences are saved locally to this device.
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "pulse",
        title: "Life Pulse Analytics",
        icon: Activity,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300 italic">"What you measure, you can manage." Track the key metrics of your life in real-time.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="text-blue-400 font-black text-xs uppercase mb-2">Security Score</h5>
                        <p className="text-[10px] text-gray-500">Live monitoring of your vault. It detects common passwords, old secrets, and potential security holes. High Score = High Safety.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="text-emerald-400 font-black text-xs uppercase mb-2">Net Worth Tracker</h5>
                        <p className="text-[10px] text-gray-500">Calculates the total value of your assets (Homes, Vehicles, Collections). Useful for tracking overall financial growth.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="text-red-400 font-black text-xs uppercase mb-2">Active Health Vitals</h5>
                        <p className="text-[10px] text-gray-500">Summary of recent vitals (BP/Weight) and medication compliance. Warns you if a required dose has been missed.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="text-indigo-400 font-black text-xs uppercase mb-2">Subscription Burn</h5>
                        <p className="text-[10px] text-gray-500">Monitors your monthly expenditures on digital services. Helps you see where your "digital leaks" are coming from.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="text-amber-400 font-black text-xs uppercase mb-2">Goal Trajectory</h5>
                        <p className="text-[10px] text-gray-500">A progress indicator for your most important life targets. Shows percentage of sub-tasks completed.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "media",
        title: "Secure Media Vault",
        icon: Image,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">A military-grade encrypted gallery for your most private photos and documents.</p>
                <div className="grid grid-cols-1 gap-4">
                    <div className="p-4 border border-white/5 bg-black/20 rounded-xl">
                        <h5 className="text-xs font-black text-blue-400 uppercase mb-1">Encrypted Gallery</h5>
                        <p className="text-xs text-gray-400">Photos uploaded here are encrypted before storage. They are only decrypted in your browser when you view them.</p>
                    </div>
                    <div className="p-4 border border-white/5 bg-black/20 rounded-xl">
                        <h5 className="text-xs font-black text-blue-400 uppercase mb-1">Metadata Stripping</h5>
                        <p className="text-xs text-gray-400">Our vault automatically strips location and device data (EXIF) from photos to ensure your privacy is absolute.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "knowledge",
        title: "Knowledge Vault",
        icon: BookOpen,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Your personal Wikipedia and reference library.</p>
                <div className="space-y-3">
                    <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                        <span className="text-yellow-400 font-bold text-xs uppercase block mb-1">SOPs & Guides</span>
                        <p className="text-xs text-gray-400">Store "Standard Operating Procedures" for your home, business, or digital workflows.</p>
                    </div>
                    <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                        <span className="text-yellow-400 font-bold text-xs uppercase block mb-1">Reference Library</span>
                        <p className="text-xs text-gray-400">Keep safe copies of manuals, code snippets, and research papers.</p>
                    </div>
                    <div className="p-3 bg-violet-500/10 rounded-xl border border-violet-400/25">
                        <span className="text-violet-300 font-bold text-xs uppercase block mb-1">SLH App Map (Admin Only)</span>
                        <p className="text-xs text-gray-300">Inside App Dev Journal, admins see an isolated SLH App Map tab to sync apps and sub-apps from the registry, import file/table scans (<code className="px-1 rounded bg-black/40">npm run slh-map:scan</code>), track status/issues/changelogs, and export JSON or Markdown. Never store keys, passwords, or tokens here.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "goals",
        title: "Goals & Targets",
        icon: Target,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Turn your dreams into actionable steps.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-purple-500/5 border border-purple-500/10 rounded-2xl">
                        <h5 className="font-bold text-purple-400 text-sm mb-2">Atomic Habit Stacks</h5>
                        <p className="text-xs text-gray-400">Chain goals together to build high-stability routines. Use the <strong>Stability Index</strong> to measure how resilient your habits are to life's chaos.</p>
                    </div>
                    <div className="p-4 bg-indigo-500/5 border border-indigo-500/10 rounded-2xl">
                        <h5 className="font-bold text-indigo-400 text-sm mb-2">The Linked Chain</h5>
                        <p className="text-xs text-gray-400">Visualize your streaks as a literal continuous chain. If you miss a day, the chain breaks visually, giving you a psychological incentive to 'don't break the chain'.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "passwords",
        title: "Passwords & Secrets",
        icon: Key,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Beyond just passwords—store everything that needs to stay secret with on-demand decryption and a desktop 3-pane workspace.</p>
                <div className="space-y-4">
                    <div className="p-4 border border-blue-500/20 bg-blue-500/5 rounded-xl">
                        <span className="text-xs font-black text-blue-400 uppercase block mb-1">Desktop 3-Pane Workspace</span>
                        <p className="text-sm text-gray-300">On desktop screens, Vault uses a collapsible left rail (All, Favorites, Recent, Archived, Deleted + folder tree), a main list with <strong>Cards</strong>, <strong>Compact</strong>, and <strong>Table</strong> views plus a right-edge <strong>A–Z ruler</strong>, and a slide-in details drawer on the right (press <strong>Esc</strong> to close).</p>
                    </div>
                    <div className="p-4 border border-white/5 bg-black/20 rounded-xl">
                        <span className="text-xs font-black text-gray-500 uppercase block mb-1">Shortcuts, Drag-to-Folder & Bulk Actions</span>
                        <p className="text-sm text-gray-400">Press <strong>/</strong> to focus Search, use <strong>↑ / ↓</strong> arrows in Table view to move between rows, drag any card onto a folder tile or sidebar folder to move it (with an <strong>Undo</strong> toast), or select multiple rows in Table view to bulk-move, favorite, archive, or delete.</p>
                    </div>
                    <div className="p-4 border border-emerald-500/20 bg-emerald-500/5 rounded-xl">
                        <span className="text-xs font-black text-emerald-400 uppercase block mb-1">On-Demand Secrets, Retry & Auto-Clear</span>
                        <p className="text-sm text-gray-300">Passwords are never placed in the list DOM—they load on demand via a per-record cache (with a 10s timeout and Retry button on network errors). Copy, Reveal, and Edit unlock once details finish loading; revealed passwords auto-hide after <strong>15 seconds</strong>, and copied passwords clear from your clipboard after <strong>30 seconds</strong>.</p>
                    </div>
                    <div className="p-4 border border-cyan-500/20 bg-cyan-500/5 rounded-xl">
                        <span className="text-xs font-black text-cyan-300 uppercase block mb-1">Vault Colors & Website Icons Privacy</span>
                        <p className="text-sm text-gray-300">Switch <strong>Vault colors</strong> between <strong>By letter</strong> (default), <strong>By category</strong>, or <strong>Cyan accent</strong>. When <strong>Show website icons</strong> is On, favicons are fetched through our own server route (<code>/api/vault-favicon</code>) with 30-day caching so your browser never contacts third-party icon services; turn it Off anytime to use letter avatars only.</p>
                    </div>
                    <div className="p-4 border border-white/5 bg-black/20 rounded-xl">
                        <span className="text-xs font-black text-gray-500 uppercase block mb-1">Categories, Generator & Auto-Fill</span>
                        <p className="text-sm text-gray-400">Organize by Logins, Finance, Shopping, Social, Work, Health, Travel, Utilities, and custom folders. Use the built-in password generator or Chrome Extension to auto-fill credentials.</p>
                    </div>
                    <div className="p-4 border border-yellow-500/10 bg-yellow-500/5 rounded-xl">
                        <span className="text-xs font-black text-yellow-500 uppercase block mb-1">Mock Data Warning</span>
                        <p className="text-sm text-gray-400">If you see a yellow banner, you are viewing sample data. This is for demonstration only—any "Copy" or "View" actions on mock passwords will show generic sample text.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "chrome-extension",
        title: "Chrome Extension Guide",
        icon: Globe,
        content: <ChromeExtensionGuide />
    },
    {
        id: "health",
        title: "Health Hub Guide",
        icon: Heart,
        content: <HealthHubHelpGuide />
    },
    {
        id: "dr-ai",
        title: "Dr. AI Clinical Intelligence",
        icon: Sparkles,
        content: (
            <div className="space-y-6">
                <p className="text-lg text-gray-300 leading-relaxed italic">
                    "Your global clinical research assistant, powered by authoritative medical databases."
                </p>
                <div className="space-y-5 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                    <div className="p-6 rounded-[2rem] bg-indigo-600/10 border border-indigo-500/20 shadow-xl">
                        <h4 className="text-sm font-black text-indigo-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                             <Sparkles className="h-5 w-5" /> Comprehensive Explanations
                        </h4>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Unlike simple search engines, Dr. AI provides deep clinical summaries first. It synthesizes data from Wikipedia Medical, Mayo Clinic, and PubMed to give you a full overview of symptoms, causes, and treatments.
                        </p>
                    </div>

                    <div className="p-6 rounded-[2rem] bg-white/5 border border-white/10">
                        <h4 className="text-[10px] font-black text-white uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                            <HelpCircle className="h-4 w-4 text-blue-400" /> How to use Dr. AI
                        </h4>
                        <div className="space-y-4">
                            <div className="flex gap-4">
                                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-[10px] font-black font-mono">01</span>
                                <div>
                                    <h5 className="text-[11px] font-bold text-gray-200">The Bottom Input Field</h5>
                                    <p className="text-[10px] text-gray-500">This is your primary command center. Type your medical query or symptoms here and hit the Send button to begin an investigation.</p>
                                </div>
                            </div>
                            <div className="flex gap-4">
                                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-[10px] font-black font-mono">02</span>
                                <div>
                                    <h5 className="text-[11px] font-bold text-gray-200">The Top Title Area</h5>
                                    <p className="text-[10px] text-gray-500">The text at the very top is the <strong>Title</strong> of your current session. You can click it to rename the investigation for your records (e.g. "Sore Throat Log"). It is not for asking questions.</p>
                                </div>
                            </div>
                            <div className="flex gap-4">
                                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-[10px] font-black font-mono">03</span>
                                <div>
                                    <h5 className="text-[11px] font-bold text-gray-200">History & Suggestions</h5>
                                    <p className="text-[10px] text-gray-500">Use the left sidebar to jump between past sessions. After an AI response, look for "AI Suggested Investigations" chips—click them to quickly dive into related topics.</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-5 rounded-2xl bg-blue-500/5 border border-white/5">
                            <h5 className="text-[10px] font-black text-blue-400 uppercase mb-2 flex items-center gap-2">
                                <Maximize2 className="h-4 w-4" /> Focus Mode
                            </h5>
                            <p className="text-[11px] text-gray-500">Enable expanded workspace to fill your screen for deep reading. Press ESC at any time to return to the dashboard.</p>
                        </div>
                        <div className="p-5 rounded-2xl bg-emerald-500/5 border border-white/5">
                            <h5 className="text-[10px] font-black text-emerald-400 uppercase mb-2 flex items-center gap-2">
                                <FileText className="h-4 w-4" /> Research Notes
                            </h5>
                            <p className="text-[11px] text-gray-500">Keep side-notes during your session. Dr. AI automatically tracks topics but your personal observations are kept in the session notes panel.</p>
                        </div>
                    </div>

                    <div className="p-6 rounded-[2rem] bg-black/40 border border-white/5">
                        <h4 className="text-xs font-black text-gray-300 uppercase tracking-widest mb-3">Core Features & Icons</h4>
                        <ul className="space-y-3 text-[11px] text-gray-400">
                            <li className="flex gap-3"><Printer className="h-4 w-4 text-gray-500 mt-1" /> <strong>Print & PDF:</strong> Direct export of the consultation history for your physical doctor.</li>
                            <li className="flex gap-3"><Archive className="h-4 w-4 text-gray-500 mt-1" /> <strong>History Vault:</strong> All sessions are saved, editable, and archivable in the left sidebar.</li>
                            <li className="flex gap-3"><Shield className="h-4 w-4 text-gray-500 mt-1" /> <strong>Privacy:</strong> Research queries are parsed through an anonymized proxy. No medical data is tied to your ID in clinical databases.</li>
                        </ul>
                    </div>

                    <div className="p-5 rounded-[2rem] bg-rose-500/10 border border-rose-500/20">
                        <h4 className="text-xs font-black text-rose-500 uppercase tracking-widest mb-2 flex items-center gap-2">
                            <AlertCircle className="h-5 w-5" /> Medical Disclaimer
                        </h4>
                        <p className="text-[10px] text-rose-300/60 font-medium">
                            Dr. AI is a research tool, not a diagnostic medical service. Always consult with a licensed healthcare professional for medical advice, diagnoses, or treatment.
                        </p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "social",
        title: "Social & Digital Life",
        icon: Globe,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Track your online presence, subscriptions, and personal memoirs.</p>
                <div className="space-y-3">
                    <div className="p-5 rounded-3xl bg-emerald-500/5 border border-emerald-500/10">
                        <span className="text-emerald-400 font-black text-[10px] uppercase block mb-2 tracking-[0.2em] flex items-center gap-2">
                           <Zap className="h-4 w-4" /> Billing Architect (Node Creep)
                        </span>
                        <p className="text-xs text-gray-400 leading-relaxed font-bold mb-3">Detect and neutralize "Digital Leaks" before they impact your cash flow.</p>
                        <ul className="space-y-2 text-[10px] text-gray-500">
                           <li className="flex gap-2"><strong>Signal Alerts:</strong> Visual countdowns for upcoming renewals.</li>
                           <li className="flex gap-2"><strong>Node Creep:</strong> Detects overlapping services (e.g., having 3 streaming apps) and suggests consolidation.</li>
                           <li className="flex gap-2"><strong>Execution Matrix:</strong> Seeing the 12-month impact of a subscription in one view.</li>
                        </ul>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "finance",
        title: "Finance & Assets",
        icon: CreditCard,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Manage your physical and digital wealth securely.</p>
                <div className="space-y-3">
                    <div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                        <CreditCard className="h-5 w-5 text-blue-400" />
                        <div>
                            <div className="text-sm font-bold">Credit/Debit Cards</div>
                            <div className="text-xs text-gray-500">Secure storage for card numbers, CVVs, and billing dates.</div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                        <DollarSign className="h-5 w-5 text-green-400" />
                        <div>
                            <div className="text-sm font-bold">Budget Manager</div>
                            <div className="text-xs text-gray-500">Track personal and business income, expenses, and profit vs loss.</div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                        <Briefcase className="h-5 w-5 text-emerald-400" />
                        <div>
                            <div className="text-sm font-bold">Business Hub</div>
                            <div className="text-xs text-gray-500">Track client info, business docs, and professional registrations.</div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                        <Database className="h-5 w-5 text-amber-400" />
                        <div>
                            <div className="text-sm font-bold">Assets & Inventory</div>
                            <div className="text-xs text-gray-500">Log high-value property, warranties, and serial numbers.</div>
                        </div>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "budget",
        title: "Budget Manager",
        icon: DollarSign,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Take control of your finances with dual Personal and Business ledgers.</p>
                <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                    <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-xl">
                        <h5 className="font-bold text-emerald-400 text-sm mb-1 uppercase tracking-tighter">Mock Data Demonstration</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">If you haven't entered any real data yet, the dashboard will pre-populate with sample entries to show how graphs, filters, and tables work. Simply click the "Clear & Start Real Tracking" button on the banner to wipe the fake data and begin tracking your true numbers.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-1 uppercase tracking-tighter">Tracking Incomes & Expenses</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Quickly add transactions specifying the date, customizable categories, and whether they are tax-deductible. The system auto-calculates your Net Profit/Loss and updates the visual cards accordingly.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-xl">
                        <h5 className="font-bold text-purple-400 text-sm mb-1 uppercase tracking-tighter">Date & Custom Range Filters</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">The Date dropdown lets you filter items from 'All Time' down to 'Today', 'This Week', 'This Month', and 'This Year'. Picking 'Custom Range' allows you to select specific Start and End dates to visualize transaction history over unique timeframes.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-xl">
                        <h5 className="font-bold text-amber-400 text-sm mb-1 uppercase tracking-tighter">Graphs & Charts</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Data visualization breaks down where your money is going via interactive bar charts, pie charts, and monthly performance line charts automatically. Hover or tap the graphs to reveal exact metric snapshots.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "auto",
        title: "Auto & Family Vehicle Records",
        icon: Car,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Keep every family vehicle, registration, insurance card, and maintenance log organized under Quick Tools &rarr; Auto.</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl bg-sky-500/5 border border-white/5">
                        <Car className="h-5 w-5 text-sky-400 mb-2" />
                        <h5 className="font-bold text-sm">Vehicles</h5>
                        <p className="text-xs text-gray-400">Make, model, year, VIN, license plate, mileage, and upcoming service dates.</p>
                    </div>
                    <div className="p-4 rounded-xl bg-sky-500/5 border border-white/5">
                        <FileText className="h-5 w-5 text-sky-400 mb-2" />
                        <h5 className="font-bold text-sm">Registration &amp; Docs</h5>
                        <p className="text-xs text-gray-400">Registration renewals, titles, insurance cards, and roadside assistance docs.</p>
                    </div>
                    <div className="p-4 rounded-xl bg-amber-500/5 border border-white/5">
                        <Wrench className="h-5 w-5 text-amber-400 mb-2" />
                        <h5 className="font-bold text-sm">Maintenance Logs</h5>
                        <p className="text-xs text-gray-400">Oil changes, tire rotations, repairs, service providers, mileage, and costs.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "mobility",
        title: "Travel Hub",
        icon: Plane,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">Keep your trips, itineraries, and travel documents ready for the runway.</p>
                <div className="p-4 rounded-xl bg-purple-500/5 border border-white/5">
                    <Plane className="h-6 w-6 text-purple-400 mb-2" />
                    <h5 className="font-bold text-sm">Travel Documents &amp; Itineraries</h5>
                    <p className="text-xs text-gray-400">Passports, Visas, Frequent Flyer numbers, bookings, and upcoming trip schedules.</p>
                </div>
            </div>
        )
    },
    {
        id: "calendar",
        title: "Central Calendar & Section Shortcuts",
        icon: Calendar,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300">
                    The central Calendar brings your Google Calendar events and dated Secure Life Hub items together without adding extra background fetches.
                </p>
                <div className="space-y-2 text-xs text-gray-300">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                        <strong className="text-white block mb-1">Calendar Shortcuts</strong>
                        Tap the Calendar button in the header of Health Hub, Doctor Visit Hub, Vehicles, Bills, Budget, Goals, Tasks, Subscriptions, Business, Travel, or Gym Day Fit Tracker to jump straight to <code className="text-cyan-300">/calendar?section=...</code> with that section&apos;s mapped calendar(s) preselected. Use Back or &ldquo;Back to ...&rdquo; to return, or tap &ldquo;Show all calendars&rdquo; to view everything.
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                        <strong className="text-white block mb-1">Full Views &amp; Persistent Upcoming Panel</strong>
                        Switch between <strong>Month</strong>, <strong>Week</strong>, <strong>Year</strong>, and <strong>Upcoming</strong> views, use Today / prev-next / Jump to date (or swipe left/right on touch screens), and search titles or locations. The merged Upcoming list (Today, Tomorrow, This week, Later with conflict badges and 30/60/90-day range) stays sticky on the right on desktop and collapsible above the calendar on phones.
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                        <strong className="text-white block mb-1">Event Popover, Quick Add &amp; Linking</strong>
                        Tap any event to view friendly dates and duration, calendar color dot, location with <strong>Open in Maps</strong> and <strong>Copy address</strong>, reminders, organizer/guest count, status, and sanitized formatted <strong>Details</strong> (with Show more/less, Copy details, clickable links, and phone links). The sticky footer keeps <strong>Add to Health Appointments</strong>, <strong>Link to an existing appointment</strong> (sorted closest-to-the-event first), and <strong>Open in Google Calendar</strong> visible even while forms are open. Adding runs a smart duplicate check (&ldquo;Looks like ...&rdquo;) before opening the prefilled Quick Add form (auto-suggesting Doctor, Facility, and Specialty, linking without creating a duplicate Google event). Events already in SLH show an <strong>In Health Appointments</strong> badge with <strong>Open appointment</strong> and <strong>Unlink</strong> (removes only the link). Editing a linked appointment syncs its date/time to Google, and deleting a linked appointment asks whether to also delete the Google event (default No).
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                        <strong className="text-white block mb-1">Section Mapping &amp; Privacy</strong>
                        Open the Calendar Settings drawer (from Calendar or global Settings) to sync preferences via <code className="text-cyan-300">app_settings</code>, map one Google calendar per section (default Primary; holiday/sports default OFF; business calendars stay hidden unless mapped), and set week start and default new-event calendar.
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                        <strong className="text-white block mb-1">Dashboard Card (Zero Auto-Fetch)</strong>
                        On the Dashboard, the Calendar card shows a &ldquo;Next 7 days&rdquo; mini list only when the shared calendar cache is already loaded; otherwise tap &ldquo;Load upcoming&rdquo; to fetch on demand.
                    </div>
                    <div id="help-google-calendar-setup" className="p-4 rounded-xl bg-blue-500/10 border border-blue-400/30 space-y-2 scroll-mt-6">
                        <strong className="text-blue-200 block text-sm">Connect your Google Calendar (Setup Guide)</strong>
                        <p>
                            <strong>What this does:</strong> shows your own Google Calendar events inside this app. Only you can see your calendar. Other users never see it, and the app owner cannot read your events.
                        </p>
                        <p>
                            <strong>What it never does:</strong> it does not send your medications or health information to Google Calendar.
                        </p>
                        <ol className="list-decimal pl-5 space-y-1">
                            <li>Tap <strong>Connect Google Calendar</strong>.</li>
                            <li>Choose the Google account that has your calendar.</li>
                            <li>You may see a screen saying &ldquo;Google hasn&apos;t verified this app&rdquo;. This is expected while the app is private to family and friends. Tap <strong>Advanced</strong>, then tap <strong>Go to Secure Life Hub (unsafe)</strong>. (If you see &ldquo;This app is in testing mode&rdquo;, ask Rick to add your email first.)</li>
                            <li>On the next screen, check the box to allow calendar access, then tap <strong>Continue</strong>.</li>
                            <li>You return to the app and your events appear. Tap <strong>Refresh</strong> to update them.</li>
                        </ol>
                        <p>
                            <strong>Why the warning?</strong> Google shows it for apps that have not finished its public review. Only connect if you trust the person who gave you this app.
                        </p>
                        <p>
                            <strong>To stop sharing:</strong> tap <strong>Disconnect</strong> on the Calendar page, or remove access any time at <span className="text-blue-300">myaccount.google.com/permissions</span>.
                        </p>
                        <p>
                            <strong>Troubleshooting:</strong> No events showing (check the right account and calendar are selected, then Refresh); &ldquo;Access blocked&rdquo; or &ldquo;Error 403 access_denied&rdquo; (the owner needs to add your email as a tester); connection stopped working after about a week (tap Reconnect; this happens while the app is in testing mode); work or school Google accounts may block third-party apps (use a personal account).
                        </p>
                        <p>
                            <strong>No Google account?</strong> Use the <strong>Local Calendar</strong>. It lives only in this app and is not connected to Google.
                        </p>
                    </div>
                    <div id="help-local-calendar" className="p-4 rounded-xl bg-teal-500/10 border border-teal-400/30 space-y-1.5 scroll-mt-6">
                        <strong className="text-teal-200 block text-sm">Local Calendar (No Google Account Needed)</strong>
                        <p>
                            Every user has a private <strong>Local Calendar</strong> stored in their own Secure Life Hub account (never sent to Google Calendar, Dr. AI, or other users). Unconnected users default to Local Calendar automatically and can add, edit, duplicate, and delete events right from the Calendar page; connected users can switch destinations in <strong>Add Event</strong>, copy a local event to Google, or move a Google event to Local Calendar. Local events appear in Month, Week, Year, Upcoming, Today, and Coming up (labeled &ldquo;Local&rdquo;, respecting Hide Details) and are included in Data Management export and App Backup.
                        </p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings",
        title: "Global Settings Overview",
        icon: Settings,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300">Take full control of your vault's security, automation, and appearance. These settings are local to this device and browser unless synced via your account provider. Use the specific help icons within each section for deeper explanations.</p>
                <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-black/20 rounded-xl border border-white/5 text-[10px] text-gray-500">
                        <strong className="text-white block mb-1 uppercase tracking-tighter tracking-widest">Account & Identity</strong>
                        Manage your profile and linked providers (Google/Email).
                    </div>
                    <div className="p-3 bg-black/20 rounded-xl border border-white/5 text-[10px] text-gray-500">
                        <strong className="text-white block mb-1 uppercase tracking-tighter tracking-widest">Security Protocols</strong>
                        2FA, Biometrics, and Master Password management.
                    </div>
                    <div className="p-3 bg-black/20 rounded-xl border border-white/5 text-[10px] text-gray-400">
                        <strong className="text-white block mb-1 uppercase tracking-tighter tracking-widest">Unified Module Registry</strong>
                        Startup View, Module Access (grouped with Select all &amp; mock toggles only where supported), and Export Vault (per-module checkboxes, never exporting OAuth tokens or API keys) all stay in sync with the sidebar automatically.
                    </div>
                    <div className="p-3 bg-black/20 rounded-xl border border-white/5 text-[10px] text-gray-400">
                        <strong className="text-white block mb-1 uppercase tracking-tighter tracking-widest">Scroll-to-Top &amp; A–Z Ruler</strong>
                        Toggle &ldquo;Show scroll-to-top button&rdquo; in Appearance (default ON). The Back to top button appears after scrolling ~300px, hides over modals or pages with their own button, and shifts left of the Vault&apos;s touch/drag # A–Z ruler.
                    </div>
                </div>
                <div className="p-4 bg-blue-500/5 border border-blue-500/10 rounded-2xl text-[11px] text-gray-400 italic">
                    Tip: Most settings are saved automatically. Look for the "Saved" toast notification at the bottom of your screen.
                </div>
            </div>
        )
    },
    {
        id: "settings-dashboard-layout",
        title: "Dashboard Layout & Privacy",
        icon: LayoutGrid,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 leading-relaxed">
                    Customize how your Secure Life Hub Dashboard is organized, which apps appear in your Favorites bar, how tiles display on desktop and phone, and which sensitive tiles stay masked until revealed.
                </p>
                <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-xs text-gray-300 space-y-1.5">
                    <div>• <strong>Two sections:</strong> The Dashboard is organized into <strong>Core Apps</strong> (on top) and <strong>Quick Tools</strong> (below), with related apps nested inside their parent tile&apos;s <strong>Menu</strong> dropdown.</div>
                    <div>• <strong>Per-user sync:</strong> Your Dashboard layout, section placement, favorites, and privacy defaults are saved under your own account and never shared with other users.</div>
                    <div>• <strong>Expand / Collapse all:</strong> Use the top toggle to open or collapse both sections at once; your state is remembered per device.</div>
                </div>
            </div>
        )
    },
    {
        id: "settings-dashboard-favorites",
        title: "Dashboard Favorites",
        icon: Pin,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 leading-relaxed">
                    Pin your most-used apps to the top Favorites bar on the Dashboard for one-tap access.
                </p>
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-gray-300 space-y-1.5">
                    <div>• <strong>Drag or tap arrows:</strong> Reorder Favorites using the drag handle or Up/Down buttons.</div>
                    <div>• <strong>Add or remove:</strong> Use the search box below the Favorites list to add any Core App, Quick Tool, or Menu sub-app, or star/unstar directly from any tile or its Menu dropdown.</div>
                    <div>• <strong>Icon-only vs Full pills:</strong> Choose Auto, Always Icons, or Always Full Pills to match your screen size.</div>
                </div>
            </div>
        )
    },
    {
        id: "settings-dashboard-display",
        title: "Display & Behavior",
        icon: Palette,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 leading-relaxed">
                    Control how Dashboard cards and sections look and behave on your screen.
                </p>
                <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-xs text-gray-300 space-y-1.5">
                    <div>• <strong>Compact mode:</strong> Tighter spacing so more tiles fit without scrolling.</div>
                    <div>• <strong>Section defaults:</strong> Choose whether Core Apps and Quick Tools start expanded or collapsed.</div>
                    <div>• <strong>Tooltips:</strong> Turn hover tooltips on or off across the hub.</div>
                </div>
            </div>
        )
    },
    {
        id: "settings-dashboard-privacy",
        title: "Dashboard Privacy",
        icon: Shield,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 leading-relaxed">
                    Protect sensitive numbers and summaries on your Dashboard when someone is standing nearby.
                </p>
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-gray-300 space-y-1.5">
                    <div>• <strong>Mask sensitive tiles by default:</strong> Hides counts and previews for sensitive apps (like Passwords, Financial Cards, Health, and Social Security) until you tap Reveal.</div>
                    <div>• <strong>Private per account:</strong> Your privacy toggles apply only to your own signed-in account.</div>
                </div>
            </div>
        )
    },
    {
        id: "settings-dashboard-apps",
        title: "Apps Order & Visibility",
        icon: LayoutDashboard,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 leading-relaxed">
                    Reorder, move, or hide tiles between Core Apps (top) and Quick Tools (bottom) on your Dashboard.
                </p>
                <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-xs text-gray-300 space-y-1.5">
                    <div>• <strong>Move between sections:</strong> Tap the switch button on any app to move it between Core Apps and Quick Tools (saved per user).</div>
                    <div>• <strong>Merged &amp; shortcut Menu apps:</strong> Financial Cards (shortcut) &amp; Security Audit live in Vault&apos;s Menu, Clients in Business, Habit Stack in Goals, Vehicles / Registration &amp; Docs / Maintenance Logs in Auto&apos;s Menu, Secure Notes in Sticky Notes, Smart Bills &amp; Asset Ledger in Budget Manager, and all Social Security &amp; Medicare sections (Today, My Benefits, Deposit Log, Medicare, Paperwork, Contacts &amp; Links, Help, Tools) in Social Security&apos;s Menu.</div>
                    <div>• <strong>Hide without deleting:</strong> Tapping the eye icon hides a tile from your Dashboard without deleting any data inside that app.</div>
                    <div>• <strong>Reorder:</strong> Use the Up/Down arrows to put your daily apps at the top.</div>
                </div>
            </div>
        )
    },
    {
        id: "settings-app-access-control",
        title: "App Access Control (Admin)",
        icon: Shield,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 leading-relaxed">
                    Admin-only control panel for managing which SLH apps each registered user is allowed to access. Enforced both in the UI and by Supabase Row Level Security (RLS).
                </p>
                <div className="space-y-3 text-xs text-gray-300">
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-1.5">
                        <div className="font-bold text-amber-300">Default Access &amp; Three Levels</div>
                        <div>• <strong>17 of 21 Dashboard apps allowed by default (Full control of own data):</strong> Vault (incl. Security Audit), Budget Manager (incl. Smart Bills &amp; Asset Ledger), Health, Calendar, Business (incl. Clients), Goals (incl. Habit Stack), Database, Gym Day Fit Tracker, Sticky Notes (incl. Secure Notes), Financial Cards, Subscriptions, Social, Diary, Travel, Auto, Contacts, and ToDo.</div>
                        <div>• <strong>Restricted by default (No access):</strong> Media, Social Security &amp; Medicare, App Dev Journal, AG Account Tracker, <strong>Google Calendar connection</strong>, <strong>Bank import (Budget Manager)</strong>, and any new app added in the future.</div>
                        <div>• <strong>Bank import (optional add-on, OFF by default):</strong> Even when permitted, Bank import stays OFF for every user until toggled ON in <strong>Settings → Automation → Bank import (Budget Manager)</strong>. Supports CSV &amp; QFX/OFX files parsed in-browser with duplicate protection, batch Undo, and optional Social Security Deposit Log detection.</div>
                        <div>• <strong>Google Calendar connection (separate from Calendar):</strong> Users can use the Calendar app for their own SLH events by default, while connecting a Google account defaults to <strong>No access</strong>. When not granted, Connect Google is hidden and all Google OAuth/sync API routes are blocked on the server. Revoking permission immediately deletes that user&apos;s stored Google token and stops syncing.</div>
                        <div>• <strong>Explicit overrides always win:</strong> Any setting you change per user (No access, View only, or Full control) overrides the default in either direction.</div>
                        <div>• <strong>Blank slate &amp; isolation:</strong> Defaults only open each app for that user&apos;s own private data — every user starts with a blank slate and can never see another user&apos;s records.</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/25 space-y-1.5">
                        <div className="font-bold text-blue-300">User Accounts &amp; Forced Password Change</div>
                        <div>• <strong>Add User:</strong> Create an account with an email and a temporary password (8+ chars, or click Generate). No email is sent; copy the one-time password and share it privately.</div>
                        <div>• <strong>Forced password change:</strong> Admin-created and password-reset users are flagged in server-only <code>app_metadata</code>. On sign-in, they see a full-screen <em>Create your new password</em> gate and have <strong>No access</strong> to any app until they set a new password.</div>
                        <div>• <strong>Reset, Disable, or Delete:</strong> Reset sets a new temporary password and re-flags forced change. Disable blocks sign-in without deleting data. Delete permanently removes the user and all of their SLH data after typed email confirmation.</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
                        <div className="font-bold text-emerald-300">Privacy &amp; Admin Role Protection</div>
                        <div>• <strong>Password Vault stays private:</strong> Even as admin, other users&apos; Password Vault contents are strictly private under database RLS — admin manages app access and users, never other users&apos; passwords.</div>
                        <div>• <strong>Protected Admin role:</strong> Only the admin can add/manage users or change permissions, and admin accounts cannot be deleted, disabled, or downgraded.</div>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-account",
        title: "Account & Identity",
        icon: User,
        content: (
            <div className="space-y-4">
                <p className="text-gray-300 italic">Your digital footprint within the Secure Life Hub ecosystem.</p>
                <div className="space-y-4">
                    <div className="p-5 bg-blue-500/5 border border-blue-500/10 rounded-2xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-2 flex items-center gap-2"><Globe className="h-4 w-4" /> Provider Transparency</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            We support both Google OAuth and traditional Email/Password logins. Your provider is shown here to help you identify which credentials you need for the Chrome Extension.
                        </p>
                    </div>
                    <div className="p-5 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="font-bold text-white text-sm mb-2">Security Note</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Logging in via Google uses their secure authentication flow. We never receive your Google password; we only receive a secure token to verify your identity.
                        </p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-security",
        title: "Security Protocols",
        icon: Shield,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300">The core mechanisms protecting your encrypted vault.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-purple-500/5 border border-purple-500/10 rounded-xl">
                        <h5 className="font-bold text-purple-400 text-sm mb-1">Two-Factor Auth (2FA)</h5>
                        <p className="text-xs text-gray-400">The most important defense. Even if someone steals your Master Password, they cannot enter without your secondary physical device or app code. We use standard TOTP/Email 2FA for maximum compatibility.</p>
                    </div>
                    <div className="p-4 bg-blue-500/5 border border-blue-500/10 rounded-xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-1">Biometric Login / Passkeys</h5>
                        <p className="text-xs text-gray-400">Unlock your vault instantly using your Fingerprint or FaceID. This registers a unique cryptographic "Passkey" on this hardware. Note: You must re-enable this on every new device you use.</p>
                    </div>
                    <div className="p-4 bg-amber-500/5 border border-amber-500/10 rounded-xl">
                        <h5 className="font-bold text-amber-400 text-sm mb-1">Remember Master Password</h5>
                        <p className="text-[10px] text-gray-500 italic mb-2">⚠️ CAUTION: Only for trusted personal computers.</p>
                        <p className="text-xs text-gray-400 leading-relaxed">Saves your master secret in your browser's local storage so you don't have to type it every time. <span className="text-amber-300">Never enable this on shared or public computers.</span></p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-automation",
        title: "Automation & Access",
        icon: Clock,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300">Streamline your workflow without sacrificing security.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-2 flex items-center gap-2"><Clock className="h-4 w-4" /> Auto-Lock Timer</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Sets the "idle timeout." After this period of inactivity, the hub will automatically purge your session and lock the vault. For maximum security, use <span className="text-white">5-10 minutes</span>.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/5 rounded-2xl">
                        <h5 className="font-bold text-purple-400 text-sm mb-2">Startup Configuration</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Choose your landing page. If you primarily use the hub for health tracking, set your startup page to <span className="text-white">Health records</span> to skip the dashboard on login.</p>
                    </div>
                    <div className="p-4 bg-white/10 border border-white/5 rounded-2xl">
                        <h5 className="font-bold text-emerald-400 text-sm mb-2 flex items-center gap-2"><Globe className="h-4 w-4" /> Browser Auto-Fill</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Allows the Secure Life Hub extension to talk to this vault. When enabled, your passwords can be injected directly into login forms on other websites.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-appearance",
        title: "Interface & Appearance",
        icon: Sun,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300 italic">"Security should be beautiful." Customize your visual experience.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 bg-blue-500/5 border border-white/5 rounded-xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-1 uppercase tracking-tighter">Theme Modes</h5>
                        <p className="text-[10px] text-gray-500">Toggle between Dark and Light mode. Our Dark theme reduces eye strain and implements glassmorphism for a premium feel.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-recents",
        title: "Recent Activity History",
        icon: RotateCcw,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300 leading-relaxed">Manage your navigation footprint. The "Recents" list tracks your latest changes and page visits for quick jumping.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-white/5 border border-white/10 rounded-2xl">
                        <h5 className="font-bold text-emerald-400 text-sm mb-2 flex items-center gap-2"><Trash className="h-4 w-4" /> Individual Deletion</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">You can now remove single items from your recently visited list in Settings without clearing your entire history. This is ideal for hiding specific records you just edited from shoulder-surfers.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/10 rounded-2xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-2">Reset All History</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">The <span className="text-blue-200">Reset</span> button wipes your entire recent history by setting a new "Cutoff Date." Old activity is hidden, while new activity starting <span className="italic">now</span> will begin to populate normally.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-data",
        title: "Vault Data Management",
        icon: Database,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300">Maintain full control over your vault's data lifecycle.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-blue-500/5 border border-blue-500/10 rounded-xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-1 uppercase tracking-tighter">Backup & Recovery</h5>
                        <p className="text-xs text-gray-400">Export your entire vault as an encrypted JSON file. This is the ultimate safety net. You can re-import this file on a new device to restore all your secrets instantly.</p>
                    </div>
                    <div className="p-4 bg-purple-500/5 border border-purple-500/10 rounded-xl">
                        <h5 className="font-bold text-purple-400 text-sm mb-1 uppercase tracking-tighter">Export Vault</h5>
                        <p className="text-xs text-gray-400">Downloads a raw copy of your data. Keep this file extremely safe, as it contains all your stored credentials and health history.</p>
                    </div>
                    <div className="p-4 bg-yellow-500/5 border border-yellow-500/10 rounded-xl text-yellow-500 font-bold border-dashed">
                        <h5 className="font-bold text-yellow-400 text-sm mb-1 uppercase tracking-tighter">Wipe All Mock Data</h5>
                        <p className="text-xs text-yellow-600">The "Demo Mode" toggle adds sample records for you to explore. If you've finished testing and want to clean those up while keeping your real records, use this mass-cleanup tool.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-access",
        title: "Module Access Controls",
        icon: Lock,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300">Control PIN restriction and mock data demonstration for each module.</p>
                <div className="space-y-4">
                    <div className="p-5 bg-emerald-500/5 border border-emerald-500/10 rounded-3xl">
                        <h5 className="font-black text-emerald-400 text-xs uppercase tracking-widest mb-3 flex items-center gap-2"><Lock className="h-4 w-4" /> Toggle Access Lock</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Some modules (like your Diary or Health Records) are more sensitive than others. You can lock these with an independent 4-digit PIN using the right-side toggle switch. 
                            <br /><br />
                            Even if your computer is unlocked and the main vault is open, these specific modules will remain shielded until the correct PIN is entered.
                        </p>
                    </div>
                    <div className="p-5 bg-yellow-500/5 border border-yellow-500/10 rounded-3xl">
                        <h5 className="font-black text-yellow-400 text-xs uppercase tracking-widest mb-3 flex items-center gap-2"><Database className="h-4 w-4" /> Toggle Mock Data</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Perfect for exploring the possibilities of Secure Life Hub without having to manually input your data at the start. Use the left-side yellow toggle to flip a module into "Demo Data" mode.
                            <br /><br />
                            This replaces your real data with interactive fake transactions temporarily. Safe to toggle without affecting your real records! Toggle it back off to return to your real information.
                        </p>
                    </div>
                    <div className="p-4 border border-white/5 bg-black/20 rounded-xl text-[10px] text-gray-500 italic">
                        Note: For your privacy, these settings and PINs are stored in your browser's encrypted local storage. They are device-specific.
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-test-data",
        title: "Test Data Utilities",
        icon: Database,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300 leading-relaxed">Perfect for exploring the possibilities of Secure Life Hub without having to manually input your data at the start.</p>
                <div className="p-6 bg-purple-500/5 border border-purple-500/10 rounded-3xl">
                    <h5 className="font-bold text-purple-400 text-sm mb-3">Live Injection</h5>
                    <p className="text-xs text-gray-400 leading-relaxed">Using these tools will add sample records to your vault. These look and act exactly like real data, allowing you to see how different hubs interact, how graphs trend, and how categories organize themselves.</p>
                    <p className="text-[10px] text-orange-400 font-bold mt-3 uppercase tracking-widest">Cleanup is easy:</p>
                    <p className="text-[10px] text-gray-500 italic">You can delete individual demo items later, or use the "Danger Zone" mass-wipe tools to clear a whole category at once.</p>
                </div>
            </div>
        )
    },
    {
        id: "settings-mock-data",
        title: "Mock Data Playground",
        icon: Database,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300">Test the hub's capabilities by injecting sample data into specific modules. This allows you to explore the interface and analytics before committing your own records.</p>
                <div className="space-y-4">
                    <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-xl">
                        <h5 className="font-bold text-emerald-400 text-sm mb-1 uppercase tracking-tighter">Budget Demo Data</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Instantly populate your Budget Manager with transactions, income, and goals. This lets you see the trend charts and category breakdowns without entering your own data first.</p>
                    </div>
                    <div className="p-4 bg-blue-500/5 border border-blue-500/10 rounded-xl">
                        <h5 className="font-bold text-blue-400 text-sm mb-1 uppercase tracking-tighter">Health Hub Demo</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Inject sample vitals (BP, Weight), medical appointments, and daily check-ins to see how the Health Hub tracks your long-term vitality, mood trends, and medical schedule.</p>
                    </div>
                    <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl text-yellow-500 border-dashed">
                        <h5 className="font-bold text-yellow-400 text-sm mb-2 uppercase tracking-tighter flex items-center gap-2">
                             <Shield className="h-4 w-4" /> Safety & Privacy Garantuee
                        </h5>
                        <p className="text-xs text-gray-300">Mock operations are completely sandboxed. Injecting or wiping mock data will <span className="font-black underline text-white">NEVER</span> touch your real passwords, secure notes, or personal financial records you've entered manually.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/10 rounded-xl">
                        <h5 className="font-bold text-white text-sm mb-1 uppercase tracking-tighter">Safe Cleanup</h5>
                        <p className="text-xs text-gray-400">Finished exploring? Use the "Sanitize Vault" tool in the Danger Zone or click the "Remove Mocks" button on any page banner to return to a clean, empty workspace.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "reporting-engine-details",
        title: "Reporting Engine Intelligence",
        icon: FileText,
        content: (
            <div className="space-y-6">
                <p className="text-lg text-gray-300 leading-relaxed italic">
                    "Deep analytical synthesis and architectural data mapping."
                </p>
                <div className="space-y-6 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                    <div className="p-6 rounded-[2rem] bg-indigo-500/10 border border-indigo-500/20 shadow-xl">
                        <h4 className="text-sm font-black text-indigo-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                             <TrendingUp className="h-5 w-5" /> Reporting Architecture
                        </h4>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            The Reporting Engine transforms raw database records into high-level analytical documents. Every blueprint you save preserves your specific field selections and sorting logic for future audits.
                        </p>
                    </div>

                    <div className="space-y-4">
                        <div className="p-5 rounded-2xl bg-white/5 border border-white/5">
                            <h5 className="font-bold text-blue-400 text-sm mb-2 uppercase tracking-tighter">Global Summary</h5>
                            <p className="text-xs text-gray-400 leading-relaxed">
                                A comprehensive, calculated overview of your entire collection. It aggregates quantitative data, detects the most frequent parameters, and identifies the total "Data Mass" within the selected environment. Use this for a bird's-eye view of your architecture.
                            </p>
                        </div>

                        <div className="p-5 rounded-2xl bg-white/5 border border-white/5">
                            <h5 className="font-bold text-purple-400 text-sm mb-2 uppercase tracking-tighter">Logic Grouping</h5>
                            <p className="text-xs text-gray-400 leading-relaxed">
                                Automatically categorizes metrics based on their logical relationships and shared attributes. This module identifies clusters of related records and summarizes them into "Intelligence Nodes," making it easier to see structural patterns in complex databases.
                            </p>
                        </div>

                        <div className="p-5 rounded-2xl bg-white/5 border border-white/5">
                            <h5 className="font-bold text-emerald-400 text-sm mb-2 uppercase tracking-tighter">Temporal Scan</h5>
                            <p className="text-xs text-gray-400 leading-relaxed">
                                Analyzes data shifts over a time-series matrix. It monitors when records were injected or optimized and detects shifts in field values over time. Essential for tracking project timelines, inventory depletion, or historical health trends.
                            </p>
                        </div>
                    </div>

                    <div className="p-5 rounded-[2rem] bg-black/40 border border-white/5 text-[10px] text-gray-500 italic">
                        Tip: Save your custom Architect configurations as "Blueprints" to recall these specific analytical filters with a single tap.
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "secure-database",
        title: "Database Architect & Logic Engine",
        icon: Database,
        content: (
            <div className="space-y-6">
                <p className="text-lg text-gray-300 leading-relaxed italic">
                    "Total control over your custom data landscapes and structural intelligence."
                </p>
                <div className="space-y-5 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                    {/* General Usage */}
                    <div className="p-6 rounded-[2rem] bg-indigo-600/10 border border-indigo-500/20 shadow-xl">
                        <h4 className="text-sm font-black text-indigo-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                             <Database className="h-5 w-5" /> Architectural Landscapes
                        </h4>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Create custom collections for any data type. Use pre-built professional blueprints like <strong>Project Management</strong>, <strong>CRM</strong>, or <strong>Inventory</strong> to jumpstart your metadata tracking.
                            <br /><br />
                            <strong>Reordering:</strong> Use the drag-handle on the left of any collection in the sidebar to prioritize your view. This order is synced across all your devices.
                        </p>
                    </div>

                    {/* Actions Menu */}
                    <div id="help-database-actions" className="p-6 rounded-[2rem] bg-white/5 border border-white/10 scroll-mt-6">
                        <h4 className="text-[10px] font-black text-white uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                            <Settings className="h-4 w-4 text-blue-400" /> Engine Controls (Actions)
                        </h4>
                        <div className="space-y-3">
                            <div className="p-3 bg-black/20 rounded-xl border border-white/5">
                                <span className="text-blue-400 font-bold text-[10px] uppercase block mb-1">Cloud Backup & Restore</span>
                                <p className="text-[10px] text-gray-400">Export individual databases or your entire vault as JSON. Use 'Restore Database' to re-import these assets safely.</p>
                            </div>
                            <div className="p-3 bg-black/20 rounded-xl border border-white/5">
                                <span className="text-amber-400 font-bold text-[10px] uppercase block mb-1">Export CSV & Print</span>
                                <p className="text-[10px] text-gray-400">Convert your matrix data into standard CSV spreadsheets or generate a professional PDF print of your records.</p>
                            </div>
                             <div className="p-3 bg-black/20 rounded-xl border border-white/5">
                                 <span className="text-rose-500 font-bold text-[10px] uppercase block mb-1">Architecture Neutralization (Delete)</span>
                                 <p className="text-[10px] text-gray-400">Permanently delete databases with full records. Note: This action requires high-level confirmation and the <strong>Security PIN (Default: 1234)</strong>. This process is non-reversible.</p>
                             </div>
                        </div>
                    </div>

                    {/* Insights & Reports */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div id="help-data-insights" className="p-5 rounded-2xl bg-blue-500/5 border border-white/5 scroll-mt-6">
                            <h5 className="text-[10px] font-black text-blue-400 uppercase mb-2 flex items-center gap-2">
                                <TrendingUp className="h-4 w-4" /> Intelligence Insights
                            </h5>
                            <p className="text-[11px] text-gray-500 italic mb-2">"Real-time Data Visualization"</p>
                            <p className="text-[10px] text-gray-400">Visualizes your records through interactive charts. Track record growth, field distribution, and metadata shifts automatically.</p>
                        </div>
                        <div id="help-reporting-engine" className="p-5 rounded-2xl bg-emerald-500/5 border border-white/5 scroll-mt-6">
                            <h5 className="text-[10px] font-black text-emerald-400 uppercase mb-2 flex items-center gap-2">
                                <BookOpen className="h-4 w-4" /> Professional Reports
                            </h5>
                            <p className="text-[11px] text-gray-500 italic mb-2">"Custom Document Architect"</p>
                            <p className="text-[10px] text-gray-400">Build and save custom report templates. Filter your data into professional formats, save them to your vault, and print them for physical distribution.</p>
                        </div>
                    </div>

                    {/* Task Linking */}
                    <div className="p-6 rounded-[2rem] bg-indigo-600/5 border border-indigo-500/10">
                        <h4 className="text-xs font-black text-indigo-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                            <ListTodo className="h-5 w-5" /> Strategic Task Integration
                        </h4>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Every record can be linked to the <strong>Task Architect</strong>. Use the checklist icon on any record to instantly build a mission-critical objective linked back to that specific data matrix.
                        </p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "task-architect",
        title: "Task Architect Strategy Engine",
        icon: ListTodo,
        content: (
            <div className="space-y-6">
                <p className="text-lg text-gray-300 leading-relaxed italic">
                    "Absolute mission synchronization and objective execution."
                </p>
                <div className="space-y-5 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                    <div className="p-6 rounded-[2rem] bg-blue-600/10 border border-blue-500/20 shadow-xl">
                        <h4 className="text-sm font-black text-blue-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                             <Target className="h-5 w-5" /> Execution Matrix Controls
                        </h4>
                        <p className="text-xs text-gray-400 leading-relaxed">
                            Organize your tasks by Priority (Low to Urgent) and Status (Active, In-Progress, Completed). 
                            <br /><br />
                            <strong>Filtering:</strong> Use the multi-select filters to isolate tasks by their source database, specific tags, or urgent priority levels.
                        </p>
                    </div>

                    <div className="p-6 rounded-[2rem] bg-white/5 border border-white/10">
                        <h4 className="text-[10px] font-black text-white uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                            <Activity className="h-4 w-4 text-emerald-400" /> Operational Modes
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-4 bg-black/20 rounded-xl border border-white/5">
                                <span className="text-emerald-400 font-bold text-[10px] uppercase block mb-1">Sub-Task Management</span>
                                <p className="text-[9px] text-gray-500">Break down complex objectives into smaller manageable steps. Completion automatically updates the primary task's progress trajectory.</p>
                            </div>
                            <div className="p-4 bg-black/20 rounded-xl border border-white/5">
                                <span className="text-indigo-400 font-bold text-[10px] uppercase block mb-1">Linked Intelligence</span>
                                <p className="text-[9px] text-gray-500">Tasks created from the Secure Database include direct links back to their source records, ensuring you have total context during execution.</p>
                            </div>
                        </div>
                    </div>

                    <div className="p-5 rounded-[2rem] bg-rose-500/10 border border-rose-500/20">
                        <h4 className="text-xs font-black text-rose-500 uppercase tracking-widest mb-2 flex items-center gap-2">
                            <AlertCircle className="h-5 w-5" /> Critical Path Monitoring
                        </h4>
                        <p className="text-[10px] text-rose-300/60 font-medium leading-relaxed">
                           Tasks marked as <strong>'Urgent'</strong> are prioritized in your Life Pulse dashboard and highlighted with an active pulse effect, ensuring they remain the center of your operational focus.
                        </p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "settings-danger-zone",
        title: "The Danger Zone",
        icon: AlertCircle,
        content: (
            <div className="space-y-6">
                <p className="text-gray-300 leading-relaxed font-bold bg-red-500/10 p-3 rounded-lg border border-red-500/20 text-red-500">
                    Irreversible Actions. We cannot recover data deleted using these tools.
                </p>
                <div className="space-y-4">
                    <div className="p-4 bg-yellow-500/5 border border-yellow-500/20 rounded-2xl">
                        <h5 className="font-bold text-yellow-500 text-sm mb-2">Sanitize Vault (Wipe Mocks)</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">The safe way to clean your workspace. This tool resets all "Demo Session" flags in your browser and deletes any physical mock records from the database. <span className="text-white font-bold">Your real passwords and records stay exactly where they are.</span></p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/10 rounded-2xl">
                        <h5 className="font-bold text-red-400 text-sm mb-2">Individual Page Wipe</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">Choose a specific module (like <span className="text-white">Vehicles</span> or <span className="text-white">Passwords</span>) and delete all items within it in one click. Other sections remain untouched.</p>
                    </div>
                    <div className="p-4 bg-white/5 border border-white/10 rounded-2xl">
                        <h5 className="font-bold text-red-500 text-sm mb-2 flex items-center gap-2"><AlertCircle className="h-4 w-4" /> Nuclear Wipe</h5>
                        <p className="text-xs text-gray-400 leading-relaxed">The absolute last resort. This deletes EVERY record across your entire vault, including folders, passwords, and medical data. This resets your account to a baseline, factory-fresh state.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "biometrics",
        title: "Biometric Login",
        icon: Smartphone,
        content: (
            <div className="space-y-4 text-sm leading-relaxed">
                <p className="text-gray-300">Unlock your vault instantly using your phone or computer's built-in security.</p>

                <div className="space-y-4">
                    <div className="p-4 border border-white/5 bg-blue-500/5 rounded-xl">
                        <h5 className="font-bold text-blue-400 mb-1">What is a Passkey?</h5>
                        <p className="text-xs text-gray-400">A Passkey is the digital handshake between your device and this hub. It uses your Fingerprint or FaceID to unlock a secret key stored safely on your phone. No biometric data ever leaves your device.</p>
                    </div>

                    <div className="space-y-3">
                        <h5 className="font-bold text-white uppercase text-[10px] tracking-widest">How to Enable:</h5>
                        <ul className="space-y-2 text-xs text-gray-400">
                            <li className="flex gap-2">
                                <span className="text-blue-500 font-bold">01.</span>
                                <span>Go to <span className="text-white">Settings</span> while logged in.</span>
                            </li>
                            <li className="flex gap-2">
                                <span className="text-blue-500 font-bold">02.</span>
                                <span>Find <span className="text-white font-bold">Biometric Login</span> and toggle it ON.</span>
                            </li>
                            <li className="flex gap-2">
                                <span className="text-blue-500 font-bold">03.</span>
                                <span>When prompted by your OS, choose <span className="text-white">"This Device"</span> and scan your finger/face.</span>
                            </li>
                        </ul>
                    </div>

                    <div className="p-4 border border-white/5 bg-amber-500/5 rounded-xl">
                        <h5 className="font-bold text-amber-400 mb-1 flex items-center gap-2"><Key className="h-3 w-3" /> Troubleshooting</h5>
                        <p className="text-[10px] text-gray-400">If you move to a new website address (like netlify.app), your old passkey will stop working for security. Simply go to settings, toggle biometrics OFF and then back ON to create a fresh key.</p>
                    </div>
                </div>
            </div>
        )
    },
    {
        id: "recovery",
        title: "Security Recovery",
        icon: AlertCircle,
        content: (
            <div className="space-y-4 text-sm">
                <p className="text-gray-300">Forgot your module PIN or access code? Here is how to regain access.</p>
                <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/10">
                        <h5 className="font-bold text-blue-400 mb-1 tracking-tight">Option 1: Danger Zone Reset</h5>
                        <p className="text-xs text-gray-400">If you can still access the <span className="text-white">Settings</span> page, you can use the Master Reset tool in the <span className="text-red-500 font-bold">Danger Zone</span>. This will clear all module locks (Health, Diary, etc.) instantly.</p>
                    </div>
                    <div className="p-4 rounded-xl bg-orange-500/5 border border-orange-500/10">
                        <h5 className="font-bold text-orange-400 mb-1 tracking-tight">Option 2: Clear Site Data</h5>
                        <p className="text-xs text-gray-400">If you are locked out of Settings, you can clear your browser's local storage for this site. This resets all local PINs without deleting your encrypted data in the database.</p>
                        <p className="text-[10px] text-gray-500 mt-2 italic">How: Browser Settings → Privacy → Site Settings → Secure Life Hub → Clear Data.</p>
                    </div>
                    <div className="p-4 border border-white/5 bg-black/20 rounded-xl">
                        <h5 className="font-bold text-white text-xs uppercase mb-1">Important Note</h5>
                        <p className="text-xs text-gray-400">Module PINs are stored ONLY on your device for maximum privacy. We cannot reset them remotely via email.</p>
                    </div>
                </div>
            </div>
        )
    }
]

export const HELP_PAGE_IDS: string[] = HELP_PAGES.map((p) => p.id)

export default function HelpModal({ isOpen, onClose, theme, initialPageId }: { isOpen: boolean, onClose: () => void, theme: string, initialPageId?: string }) {
    const [currentPageIndex, setCurrentPageIndex] = useState(() => {
        const introIdx = HELP_PAGES.findIndex((p) => p.id === "intro")
        return introIdx !== -1 ? introIdx : 0
    })
    const [showTocLanding, setShowTocLanding] = useState(false)
    const [activeSubSectionId, setActiveSubSectionId] = useState<string | null>(null)
    const [showMobileTOC, setShowMobileTOC] = useState(false)

    // Handle initial page jump on open using authoritative module-registry helpSection
    useEffect(() => {
        if (!isOpen) return
        const requested = (initialPageId || "").trim()
        if (!requested) {
            setShowTocLanding(true)
            setActiveSubSectionId(null)
            return
        }

        const resolved = resolveHelpTarget(requested)
        const targetPageId = resolved?.pageId || requested
        const targetSubId = resolved?.subSectionId || null
        const idx = HELP_PAGES.findIndex((p) => p.id === targetPageId)

        if (idx !== -1) {
            setShowTocLanding(false)
            setCurrentPageIndex(idx)
            setActiveSubSectionId(targetSubId)

            const scrollTargetId = targetSubId || (requested !== targetPageId ? requested : null)
            if (scrollTargetId) {
                setTimeout(() => {
                    const element = document.getElementById(`help-${scrollTargetId}`)
                    if (element) {
                        element.scrollIntoView({ behavior: "smooth", block: "center" })
                        element.classList.add("ring-2", "ring-blue-400", "transition-all")
                        setTimeout(() => {
                            element.classList.remove("ring-2", "ring-blue-400")
                        }, 1800)
                    }
                }, 300)
            }
        } else {
            // NEVER fall back to index 0 (Sticky Notes) — open the Table of Contents instead
            if (process.env.NODE_ENV !== "production") {
                console.warn(`[HelpModal] Unknown help target "${requested}" — opening Table of Contents.`)
            }
            setShowTocLanding(true)
            setActiveSubSectionId(null)
        }
    }, [isOpen, initialPageId])

    // Keyboard Left/Right arrow navigation while Help modal is open (must stay above early return!)
    useEffect(() => {
        if (!isOpen) return
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
            if (e.key === "ArrowRight") {
                e.preventDefault()
                setCurrentPageIndex((prev) => Math.min(HELP_PAGES.length - 1, prev + 1))
            } else if (e.key === "ArrowLeft") {
                e.preventDefault()
                setCurrentPageIndex((prev) => Math.max(0, prev - 1))
            } else if (e.key === "Escape") {
                onClose()
            }
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [isOpen, onClose])

    if (!isOpen) return null

    const currentPage = HELP_PAGES[currentPageIndex]
    const isFirstPage = currentPageIndex === 0
    const isLastPage = currentPageIndex === HELP_PAGES.length - 1

    const handleNext = () => {
        if (!isLastPage) setCurrentPageIndex(prev => prev + 1)
    }

    const handlePrev = () => {
        if (!isFirstPage) setCurrentPageIndex(prev => prev - 1)
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[150] flex items-center justify-center p-2 sm:p-4 md:p-8 animate-in fade-in duration-300 backdrop-blur-md bg-black/60"
            onClick={onClose}
        >
            <div 
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-5xl h-[92dvh] max-h-[92dvh] md:h-[min(86dvh,800px)] flex flex-col md:flex-row rounded-[1.5rem] md:rounded-[2.5rem] overflow-hidden shadow-2xl border ${theme === 'light' ? 'bg-white border-gray-200' : 'bg-[#121212] border-white/10'}`}
            >

                {/* TOC Sidebar - Collapsible on mobile */}
                <div className={`w-full md:w-80 flex-shrink-0 min-h-0 border-b md:border-b-0 md:border-r ${theme === 'light' ? 'bg-gray-50 border-gray-200' : 'bg-black/90 md:bg-black/40 border-white/10'} ${showMobileTOC ? 'flex h-full fixed inset-0 z-[200] md:relative md:inset-auto animate-in slide-in-from-left duration-300' : 'hidden md:flex'} flex-col`}>

                    <div className="p-8 border-b border-white/5 flex items-center gap-3">
                        <Logo size="sm" />
                        <div>
                            <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">Hub Manual</h2>
                            <p className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Table of Contents</p>
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
                        {HELP_PAGES.map((page, idx) => (
                            <button
                                key={page.id}
                                onClick={() => {
                                    setShowTocLanding(false)
                                    setActiveSubSectionId(null)
                                    setCurrentPageIndex(idx)
                                    setShowMobileTOC(false)
                                }}
                                className={`w-full flex items-center gap-3 p-4 rounded-2xl transition-all ${!showTocLanding && currentPageIndex === idx
                                    ? 'bg-blue-600 text-white shadow-xl translate-x-1'
                                    : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
                            >
                                <page.icon className={`h-5 w-5 ${!showTocLanding && currentPageIndex === idx ? 'text-white' : 'text-gray-500'}`} />
                                <span className="text-sm font-bold leading-tight">{page.title}</span>
                            </button>
                        ))}
                    </div>

                    <div className="p-6 border-t border-white/10 bg-black/40 flex flex-col gap-4">
                        <button
                            onClick={() => setShowMobileTOC(false)}
                            className="md:hidden w-full py-4 rounded-2xl bg-blue-600 text-white font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-600/20"
                        >
                            Back to Article
                        </button>
                        <div className="text-[10px] text-gray-600 text-center font-bold tracking-widest uppercase">
                            Manual v2.4.0 • SecureLifeHub
                        </div>
                    </div>
                </div>


                {/* Main Content Area */}
                <div className="flex-1 flex flex-col min-w-0 min-h-0 relative h-full">
                    {/* Top Bar */}
                    <div className="flex justify-between items-center p-4 md:p-6 pb-3 shrink-0 border-b border-white/5">
                        <div className="flex items-center gap-3 md:gap-4 min-w-0">
                            <button
                                onClick={() => setShowMobileTOC(true)}
                                className="md:hidden p-2.5 rounded-xl bg-blue-500/10 text-blue-400 shrink-0"
                                aria-label="Open Table of Contents"
                            >
                                <LayoutDashboard className="h-5 w-5" />
                            </button>
                            <div className="hidden md:block p-3.5 rounded-[1.25rem] bg-blue-500/10 text-blue-400 shrink-0">
                                <currentPage.icon className="h-8 w-8" />
                            </div>
                            <div className="min-w-0">
                                <h1 className="text-base sm:text-lg md:text-2xl font-black uppercase italic tracking-tighter text-white leading-tight truncate">
                                    {showTocLanding ? "Help Table of Contents" : currentPage.title}
                                </h1>
                                <p className="text-[10px] md:text-xs text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2">
                                    {showTocLanding ? `${HELP_PAGES.length} Help Guides` : `Section ${currentPageIndex + 1} of ${HELP_PAGES.length}`}
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 rounded-full hover:bg-white/5 transition-all group shrink-0 cursor-pointer"
                            aria-label="Close Help"
                        >
                            <X className="h-6 w-6 text-gray-400 group-hover:text-white transition-colors" />
                        </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 custom-scrollbar">
                        <div className={`p-5 md:p-7 rounded-[1.5rem] md:rounded-[2rem] border min-h-[260px] ${theme === 'light' ? 'bg-white border-gray-100' : 'bg-black/20 border-white/5 shadow-inner'}`}>
                            {showTocLanding ? (
                                <div className="space-y-4">
                                    <div>
                                        <h2 className="text-lg font-black text-white">Help Table of Contents</h2>
                                        <p className="text-xs text-gray-400">Choose any module or guide section below.</p>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {HELP_PAGES.map((page, idx) => (
                                            <button
                                                key={page.id}
                                                type="button"
                                                onClick={() => {
                                                    setShowTocLanding(false)
                                                    setCurrentPageIndex(idx)
                                                }}
                                                className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-left cursor-pointer"
                                            >
                                                <page.icon className="h-4 w-4 text-blue-400 shrink-0" />
                                                <span className="text-xs font-bold text-white">{page.title}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ) : currentPage.id === "health" ? (
                                <HealthHubHelpGuide initialSectionId={activeSubSectionId} />
                            ) : currentPage.id === "passwords" ? (
                                <div className="space-y-4">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const extIdx = HELP_PAGES.findIndex((p) => p.id === "chrome-extension")
                                            if (extIdx !== -1) {
                                                setShowTocLanding(false)
                                                setActiveSubSectionId(null)
                                                setCurrentPageIndex(extIdx)
                                            }
                                        }}
                                        className="w-full text-left p-4 rounded-2xl bg-gradient-to-r from-blue-600/20 to-cyan-500/15 hover:from-blue-600/30 hover:to-cyan-500/25 border border-blue-400/40 flex items-center justify-between gap-3 transition-all cursor-pointer group"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="p-2.5 rounded-xl bg-blue-500/20 text-blue-300 shrink-0">
                                                <Globe className="h-5 w-5" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
                                                    <span>Chrome Extension Guide →</span>
                                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500/25 text-blue-200 border border-blue-400/30">v2.4.0</span>
                                                </div>
                                                <p className="text-xs text-gray-300 mt-0.5">
                                                    Install, update, Production vs Local Dev, autofill, locking, Cards checkout, troubleshooting &amp; phone Quick Fill.
                                                </p>
                                            </div>
                                        </div>
                                        <ChevronRight className="h-5 w-5 text-blue-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                                    </button>
                                    {currentPage.content}
                                </div>
                            ) : (
                                currentPage.content
                            )}
                        </div>
                    </div>

                    {/* Sticky Navigation Footer (always visible on desktop & phone with safe-area padding) */}
                    <div
                        className="sticky bottom-0 z-20 px-4 md:px-6 pt-3 border-t border-white/10 flex justify-between items-center gap-2 bg-[#121212]/95 backdrop-blur-md shrink-0"
                        style={{ paddingBottom: "max(0.85rem, env(safe-area-inset-bottom, 0px))" }}
                    >
                        <button
                            type="button"
                            onClick={handlePrev}
                            disabled={isFirstPage}
                            className={`shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-black uppercase text-xs tracking-wider border transition-all ${isFirstPage ? 'opacity-30 border-white/5 cursor-not-allowed text-gray-500' : 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200 hover:text-white cursor-pointer'}`}
                        >
                            <ChevronLeft className="h-4 w-4" /> Previous
                        </button>

                        <span className="text-[11px] font-bold text-gray-400 tabular-nums shrink-0">
                            {currentPageIndex + 1} / {HELP_PAGES.length}
                        </span>

                        {isLastPage ? (
                            <button
                                type="button"
                                onClick={onClose}
                                className="shrink-0 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
                            >
                                Done
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleNext}
                                className="shrink-0 flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
                            >
                                Next <ChevronRight className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

