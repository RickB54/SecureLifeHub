"use client"

import { CalendarShortcut } from "./calendar-shortcut"

import { useState, useEffect, useMemo } from "react"
import { Plus, Target, Trash2, CheckCircle2, Circle, Trophy, History, LayoutDashboard, TrendingUp, Calendar, Medal, Pencil, Gift, RotateCcw } from "lucide-react"
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend } from "recharts"
import AddGoalModal from "./modals/add-goal-modal"
import Lightbox from "./media/lightbox"
import { toast } from "sonner"
import { MOCKED_GOALS } from "../lib/mock-data"
import MockDataBanner from "./ui/mock-data-banner"
import { useAuth } from "./auth-provider"
import { HealthTooltip } from "./health-ui/health-tooltip"
import {
    getCachedPlanningRecords,
    isGoalRecord,
    isHabitStackRecord,
    loadSharedPlanningRecords,
    removeSharedPlanningRecord,
    subscribePlanningStore,
    upsertSharedPlanningRecord,
} from "@/lib/goals-store"

interface GoalsProps {
    records: any[]
    addItem: (item: any, options?: { skipRefresh?: boolean; throwOnError?: boolean; silentToast?: boolean }) => Promise<any>
    updateItem: (id: string, updates: any, options?: { skipRefresh?: boolean; throwOnError?: boolean; silentToast?: boolean }) => Promise<any>
    deleteItem: (id: string, type?: string, options?: { skipRefresh?: boolean }) => Promise<any>
    theme: string
    initialTab?: string
    mockSettings?: Record<string, boolean>
}

export default function Goals({ records = [], addItem, updateItem, deleteItem, theme, initialTab = "active", mockSettings }: GoalsProps) {
    const { user } = useAuth()
    const [activeTab, setActiveTab] = useState(initialTab) // 'dashboard', 'active', 'history', 'habits'
    const [showAddModal, setShowAddModal] = useState(false)
    const [editingGoal, setEditingGoal] = useState<any>(null)
    const [justCompletedGoal, setJustCompletedGoal] = useState<any>(null)
    const [planningRecords, setPlanningRecords] = useState<any[] | null>(() => getCachedPlanningRecords())

    useEffect(() => {
        setActiveTab(initialTab)
    }, [initialTab])

    // Shared cached Planning loader (loads item_metadata once, never refetches on tab switch)
    useEffect(() => {
        const unsub = subscribePlanningStore((data) => setPlanningRecords(data))
        loadSharedPlanningRecords(user?.id)
        return unsub
    }, [user?.id])

    // Lightbox State
    const [lightboxOpen, setLightboxOpen] = useState(false)
    const [lightboxItems, setLightboxItems] = useState<any[]>([])
    const [lightboxIndex, setLightboxIndex] = useState(0)

    // Strict mock-data flag: ONLY show demo data when explicitly turned ON in Settings > Module Access
    const isMockEnabled = useMemo(() => {
        if (mockSettings && typeof mockSettings["type-goals"] === "boolean") {
            return mockSettings["type-goals"]
        }
        if (typeof window !== "undefined") {
            try {
                const saved = JSON.parse(localStorage.getItem("hub_mock_settings") || "{}")
                return Boolean(saved["type-goals"])
            } catch {
                return false
            }
        }
        return false
    }, [mockSettings])

    const handleClearMockData = () => {
        if (typeof window !== "undefined") {
            try {
                const saved = localStorage.getItem("hub_mock_settings")
                const mocks = saved ? JSON.parse(saved) : {}
                mocks["type-goals"] = false
                localStorage.setItem("hub_mock_settings", JSON.stringify(mocks))
                localStorage.setItem("goals_mock_dismissed", "true")
                localStorage.setItem("goals_mock_enabled", "false")
                window.dispatchEvent(new Event("storage"))
            } catch {
                // ignore
            }
        }
    }

    const isDark = theme !== "light"

    // Merge planning store (has full item_metadata) with any real records from vault
    const realRecords = useMemo(() => {
        const byId = new Map<string, any>()
        for (const r of records || []) {
            if (!r?.id || r._isMock || String(r.id).startsWith("m")) continue
            byId.set(r.id, r)
        }
        for (const r of planningRecords || []) {
            if (!r?.id || r._isMock || String(r.id).startsWith("m")) continue
            byId.set(r.id, r)
        }
        return Array.from(byId.values())
    }, [records, planningRecords])

    const realGoals = useMemo(() => realRecords.filter(isGoalRecord), [realRecords])
    const habitStacks = useMemo(() => realRecords.filter(isHabitStackRecord), [realRecords])

    // Never show mock data when toggle is OFF; never mix mock rows into real data
    const showMockData = isMockEnabled && realGoals.length === 0

    const allGoals = useMemo(() => {
        if (showMockData) {
            return MOCKED_GOALS.map((g) => ({ ...g, _isMock: true }))
        }
        return realGoals.filter((g) => !g._isMock)
    }, [realGoals, showMockData])

    // Exact progress ratio derived directly from saved step data
    const getProgressRatio = (item: any): number => {
        const steps = Array.isArray(item?.item_metadata?.steps) ? item.item_metadata.steps : []
        if (steps.length === 0) {
            return item?.item_metadata?.status === "completed" ? 100 : 0
        }
        const completed = steps.filter((s: any) => Boolean(s?.completed)).length
        return (completed / steps.length) * 100
    }

    const getProgress = (item: any): number => Math.round(getProgressRatio(item))

    // A goal is completed only when explicitly marked completed OR all steps are checked and not explicitly reopened as active.
    const isGoalCompleted = (g: any): boolean => {
        const status = g?.item_metadata?.status
        if (status === "completed") return true
        if (status === "active" || status === "paused") return false
        const steps = Array.isArray(g?.item_metadata?.steps) ? g.item_metadata.steps : []
        return steps.length > 0 && steps.every((s: any) => Boolean(s?.completed))
    }

    const activeGoals = allGoals.filter((g) => !isGoalCompleted(g))
    const completedGoals = allGoals.filter((g) => isGoalCompleted(g))

    // Analytics Data
    const totalGoals = allGoals.length
    const completedCount = completedGoals.length
    const activeCount = activeGoals.length
    const successRate = totalGoals > 0 ? Math.round((completedCount / totalGoals) * 100) : 0

    const chartData = [
        { name: 'Active', value: activeCount, color: '#ec4899' }, // pink-500
        { name: 'Completed', value: completedCount, color: '#10b981' }, // green-500
    ]

    // Badges Logic
    const badges = [
        { id: 'starter', name: "Goal Setter", icon: Target, unlocked: totalGoals >= 1, desc: "Created your first goal" },
        { id: 'achiever', name: "Achiever", icon: CheckCircle2, unlocked: completedCount >= 1, desc: "Completed 1 goal" },
        { id: 'pro', name: "Pro Planner", icon: Trophy, unlocked: completedCount >= 5, desc: "Completed 5 goals" },
        { id: 'master', name: "Life Master", icon: Medal, unlocked: completedCount >= 10, desc: "Completed 10 goals" },
    ]

    const glassCardStyle = theme === 'light'
        ? "bg-white/80 border border-gray-200 shadow-sm hover:shadow-md"
        : "bg-[#1e1e1e] border border-white/10 hover:border-white/20"

    const toggleStep = async (item: any, stepIndex: number) => {
        if (item?._isMock || String(item?.id || "").startsWith("m")) {
            toast.info("Demo goals are read-only. Create a real goal to track progress.")
            return
        }
        const currentSteps = Array.isArray(item?.item_metadata?.steps) ? item.item_metadata.steps : []
        if (!currentSteps[stepIndex]) return

        const newSteps = currentSteps.map((s: any, idx: number) =>
            idx === stepIndex ? { ...s, completed: !s.completed } : { ...s }
        )
        const allDone = newSteps.length > 0 && newSteps.every((s: any) => Boolean(s.completed))
        const updatedMetadata = {
            ...(item.item_metadata || {}),
            is_goal: true,
            steps: newSteps,
            status: allDone ? "completed" : "active",
            completedAt: allDone ? new Date().toISOString() : null,
        }

        // Optimistic immediate update to shared planning store (no full refetch!)
        const updatedRecord = { ...item, item_metadata: updatedMetadata }
        upsertSharedPlanningRecord(updatedRecord)

        if (allDone) {
            setJustCompletedGoal(updatedRecord)
            toast.success(`Goal completed: ${item.title}!`, {
                description: updatedMetadata.reward
                    ? `Reward unlocked: ${updatedMetadata.reward}`
                    : "Moved to History — click View in History or Reopen anytime.",
                action: {
                    label: "View in History",
                    onClick: () => setActiveTab("history"),
                },
            })
        }

        try {
            const ok = await updateItem(
                item.id,
                { item_metadata: updatedMetadata },
                { skipRefresh: true, throwOnError: true, silentToast: true }
            )
            if (ok === false) throw new Error("Failed to save step progress")
        } catch (err: any) {
            // Revert optimistic update on failure
            upsertSharedPlanningRecord(item)
            if (allDone) setJustCompletedGoal(null)
            toast.error(err?.message || "Could not save step progress")
        }
    }

    const reopenGoalAsActive = async (item: any) => {
        if (item?._isMock) return
        const nextMeta = {
            ...(item.item_metadata || {}),
            is_goal: true,
            status: "active",
            completedAt: null,
        }
        upsertSharedPlanningRecord({ ...item, item_metadata: nextMeta })
        try {
            const ok = await updateItem(
                item.id,
                { item_metadata: nextMeta },
                { skipRefresh: true, throwOnError: true, silentToast: true }
            )
            if (ok === false) throw new Error("Failed to reopen goal")
            if (justCompletedGoal?.id === item.id) setJustCompletedGoal(null)
            toast.success("Goal moved back to Active Goals")
            setActiveTab("active")
        } catch (err: any) {
            upsertSharedPlanningRecord(item)
            toast.error(err?.message || "Failed to reopen goal")
        }
    }

    const openLightbox = (goal: any, photoIndex: number) => {
        const photos = goal.item_metadata?.photos || []
        const items = photos.map((url: string, idx: number) => ({
            id: `${goal.id}-photo-${idx}`,
            title: goal.title,
            category: 'Goal Photo',
            created_at: goal.created_at,
            item_metadata: { url, notes: `Photo ${idx + 1} of ${photos.length}` }
        }))
        setLightboxItems(items)
        setLightboxIndex(photoIndex)
        setLightboxOpen(true)
    }

    return (
        <div className={`h-full flex flex-col ${theme === 'light' ? 'bg-gray-50' : 'bg-[#121212]'} text-white overflow-hidden`}>
            {/* Header */}
            <div className="p-8 pb-4">
                <div className="flex justify-between items-end mb-6">
                    <div>
                        <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-pink-500 to-rose-500 flex items-center gap-3">
                            <Target className="h-8 w-8 text-pink-500" /> Goals & Timeline
                        </h1>
                        <p className={`mt-2 ${theme === 'light' ? 'text-gray-600' : 'text-gray-400'}`}>
                            Track your life goals, milestones, and achievements.
                        </p>
                    </div>
                    <CalendarShortcut section="goals" fromLabel={activeTab === "habits" ? "Habit Stack Builder" : "Goals & Timeline"} />
                </div>

                {/* Tabs */}
                <div className="flex gap-4 border-b border-white/10 pb-4 justify-between items-center">
                    <div className="flex gap-2 flex-wrap">
                        {[
                            { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, tip: 'View goal completion stats, chart, and achievement badges' },
                            { id: 'active', label: `Active Goals (${activeGoals.length})`, icon: Target, tip: 'Track in-progress goals, check off steps, and see your reward' },
                            { id: 'habits', label: 'Habit Stacks', icon: TrendingUp, tip: 'Build daily trigger-action habit chains and track streaks' },
                            { id: 'history', label: `History (${completedGoals.length})`, icon: History, tip: 'View completed goals, unlocked rewards, edit or reopen them' }
                        ].map((tab) => (
                            <HealthTooltip key={tab.id} content={tab.tip}>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`px-4 py-2 rounded-lg text-sm font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${activeTab === tab.id
                                        ? "bg-pink-600 text-white shadow-lg shadow-pink-500/20"
                                        : "text-gray-400 hover:text-white hover:bg-white/5"
                                        }`}
                                >
                                    <tab.icon className="h-4 w-4" /> {tab.label}
                                </button>
                            </HealthTooltip>
                        ))}
                    </div>
                    <HealthTooltip content="Create a new goal with steps, deadline, and completion reward">
                        <button
                            type="button"
                            onClick={() => setShowAddModal(true)}
                            className="flex items-center bg-pink-600 text-white px-6 py-2 rounded-xl shadow-md hover:bg-pink-700 transition-all font-medium text-sm cursor-pointer"
                        >
                            <Plus className="h-4 w-4 mr-2" /> Set Goal
                        </button>
                    </HealthTooltip>
                </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto px-8 pb-8 custom-scrollbar">
                {showMockData && (
                    <MockDataBanner theme={theme} onClear={handleClearMockData} isForced={isMockEnabled} pageName="Goals" />
                )}

                {/* Celebratory Reward Banner when a goal is just completed */}
                {justCompletedGoal && activeTab === "active" && (
                    <div className="mb-6 p-5 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-amber-500/15 to-pink-500/15 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in duration-300">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
                                <Trophy className="h-6 w-6" />
                            </div>
                            <div className="space-y-1">
                                <div className="text-sm font-black text-white">
                                    Goal Completed: {justCompletedGoal.title}!
                                </div>
                                {justCompletedGoal.item_metadata?.reward ? (
                                    <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                                        <Gift className="h-3.5 w-3.5" /> Reward Unlocked: {justCompletedGoal.item_metadata.reward}
                                    </div>
                                ) : (
                                    <div className="text-xs text-gray-300">
                                        Your completed goal is saved in History. You can view it there or reopen it anytime to add more steps.
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            <button
                                type="button"
                                onClick={() => {
                                    setJustCompletedGoal(null)
                                    setActiveTab("history")
                                }}
                                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                            >
                                View in History
                            </button>
                            <button
                                type="button"
                                onClick={() => reopenGoalAsActive(justCompletedGoal)}
                                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-gray-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                                <RotateCcw className="h-3.5 w-3.5" /> Keep Active
                            </button>
                            <button
                                type="button"
                                onClick={() => setJustCompletedGoal(null)}
                                className="px-2.5 py-2 rounded-xl text-gray-400 hover:text-white text-xs cursor-pointer"
                            >
                                Dismiss
                            </button>
                        </div>
                    </div>
                )}

                {/* === DASHBOARD TAB === */}
                {activeTab === 'dashboard' && (
                    <div className="space-y-6 animate-in fade-in duration-300">
                        {/* Stats Grid */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className={`p-6 rounded-2xl ${glassCardStyle} flex flex-col items-center justify-center text-center`}>
                                <div className="text-3xl font-bold text-pink-500 mb-1">{totalGoals}</div>
                                <div className="text-xs uppercase font-bold opacity-50">Total Goals</div>
                            </div>
                            <div className={`p-6 rounded-2xl ${glassCardStyle} flex flex-col items-center justify-center text-center`}>
                                <div className="text-3xl font-bold text-green-500 mb-1">{completedCount}</div>
                                <div className="text-xs uppercase font-bold opacity-50">Completed</div>
                            </div>
                            <div className={`p-6 rounded-2xl ${glassCardStyle} flex flex-col items-center justify-center text-center`}>
                                <div className="text-3xl font-bold text-orange-500 mb-1">{activeCount}</div>
                                <div className="text-xs uppercase font-bold opacity-50">In Progress</div>
                            </div>
                            <div className={`p-6 rounded-2xl ${glassCardStyle} flex flex-col items-center justify-center text-center`}>
                                <div className="text-3xl font-bold text-blue-500 mb-1">{successRate}%</div>
                                <div className="text-xs uppercase font-bold opacity-50">Success Rate</div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {/* Chart */}
                            <div className={`md:col-span-1 p-6 rounded-2xl ${glassCardStyle} min-h-[300px] flex flex-col`}>
                                <h3 className={`font-bold mb-4 flex items-center gap-2 ${theme === 'light' ? 'text-gray-900' : 'text-white'}`}>
                                    <TrendingUp className="h-5 w-5 text-pink-500" /> Status Breakdown
                                </h3>
                                <div className="flex-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={chartData}
                                                innerRadius={60}
                                                outerRadius={80}
                                                paddingAngle={5}
                                                dataKey="value"
                                            >
                                                {chartData.map((entry, index) => (
                                                    <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                                                ))}
                                            </Pie>
                                            <RechartsTooltip
                                                contentStyle={{ backgroundColor: '#1e1e1e', borderRadius: '8px', border: 'none' }}
                                                itemStyle={{ color: '#fff' }}
                                            />
                                            <Legend verticalAlign="bottom" height={36} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            {/* Badges */}
                            <div className={`md:col-span-2 p-6 rounded-2xl ${glassCardStyle}`}>
                                <h3 className={`font-bold mb-6 flex items-center gap-2 ${theme === 'light' ? 'text-gray-900' : 'text-white'}`}>
                                    <Trophy className="h-5 w-5 text-yellow-500" /> Achievements
                                </h3>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                    {badges.map(badge => (
                                        <div key={badge.id} className={`flex flex-col items-center text-center p-4 rounded-xl transition-all ${badge.unlocked
                                            ? 'bg-gradient-to-br from-yellow-500/20 to-orange-500/20 border border-yellow-500/30'
                                            : 'bg-black/20 border border-white/5 opacity-50 grayscale'
                                            }`}>
                                            <div className={`p-3 rounded-full mb-3 ${badge.unlocked ? 'bg-yellow-500 text-black shadow-lg shadow-yellow-500/20' : 'bg-gray-700 text-gray-400'}`}>
                                                <badge.icon className="h-6 w-6" />
                                            </div>
                                            <h4 className="font-bold text-sm mb-1">{badge.name}</h4>
                                            <p className="text-[10px] opacity-70">{badge.desc}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* === ACTIVE GOALS TAB === */}
                {activeTab === 'active' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in slide-in-from-right-4 duration-300">
                        {activeGoals.length === 0 ? (
                            <div className="col-span-full flex flex-col items-center justify-center pt-20 opacity-50">
                                <Target className="h-16 w-16 mb-4 text-gray-600" />
                                <p className="text-gray-500">No active goals. Set one to get started!</p>
                            </div>
                        ) : (
                            activeGoals.map(item => {
                                const steps = item.item_metadata?.steps || []
                                const progress = getProgress(item)
                                const photos = item.item_metadata?.photos || []

                                return (
                                    <div key={item.id} className={`p-6 rounded-2xl ${glassCardStyle} border-l-4 border-l-pink-500 transition-all flex flex-col`}>
                                        <div className="flex justify-between items-start mb-4">
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between mb-2">
                                                    <h3 className={`text-xl font-bold ${theme === 'light' ? 'text-gray-900' : 'text-white'}`}>{item.title}</h3>
                                                    {item.item_metadata?.targetDate && (
                                                        <span className="text-xs font-mono bg-pink-500/10 text-pink-500 px-2 py-1 rounded flex items-center gap-1">
                                                            <Calendar className="h-3 w-3" />
                                                            {new Date(item.item_metadata.targetDate).toLocaleDateString()}
                                                        </span>
                                                    )}
                                                </div>

                                                <p className={`text-sm mb-4 leading-relaxed ${theme === 'light' ? 'text-gray-600' : 'text-gray-400'}`}>
                                                    {item.item_metadata?.description || "No description provided."}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setEditingGoal(item)}
                                                className="text-gray-400 hover:text-blue-400 transition-colors ml-4 p-1"
                                                title="Edit goal"
                                            >
                                                <Pencil className="h-5 w-5" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    if (item._isMock) return
                                                    if (confirm("Delete goal?")) {
                                                        await deleteItem(item.id, "item", { skipRefresh: true })
                                                        removeSharedPlanningRecord(item.id)
                                                        toast.success("Goal deleted")
                                                    }
                                                }}
                                                className="text-gray-400 hover:text-red-500 transition-colors ml-2 p-1"
                                                title="Delete goal"
                                            >
                                                <Trash2 className="h-5 w-5" />
                                            </button>
                                        </div>

                                        {/* Progress */}
                                        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2 overflow-hidden">
                                            <div
                                                className="bg-pink-500 h-2 rounded-full transition-all duration-300 ease-out"
                                                style={{ width: `${getProgressRatio(item)}%` }}
                                            />
                                        </div>
                                        <div className="flex justify-between text-xs opacity-60 mb-4">
                                            <span>{progress}% Complete</span>
                                            <span>{steps.filter((s: any) => s.completed).length}/{steps.length} Steps</span>
                                        </div>

                                        {/* Reward preview */}
                                        {item.item_metadata?.reward && (
                                            <div className="mb-4 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 flex items-center gap-2">
                                                <Gift className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                                                <span className="font-semibold">Reward:</span>
                                                <span className="truncate">{item.item_metadata.reward}</span>
                                            </div>
                                        )}

                                        {/* Photos */}
                                        {photos.length > 0 && (
                                            <div className="mb-6 overflow-x-auto pb-2 scrollbar-hide">
                                                <div className="flex gap-2">
                                                    {photos.map((photo: string, idx: number) => (
                                                        <div
                                                            key={idx}
                                                            onClick={() => openLightbox(item, idx)}
                                                            className="h-16 w-16 flex-shrink-0 rounded-lg overflow-hidden border border-white/10 cursor-pointer hover:opacity-80 transition-opacity relative"
                                                        >
                                                            <img src={photo} alt="Goal" className="h-full w-full object-cover" />
                                                            <div className="absolute inset-0 bg-black/0 hover:bg-black/20 transition-colors" />
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Steps */}
                                        <div className="space-y-2 mt-auto">
                                            {steps.map((step: any, idx: number) => (
                                                <div
                                                    key={idx}
                                                    onClick={() => toggleStep(item, idx)}
                                                    className={`flex items-start gap-3 p-2 rounded-lg cursor-pointer transition-colors ${theme === 'light' ? 'hover:bg-gray-100' : 'hover:bg-white/5'
                                                        }`}
                                                >
                                                    <div className={`mt-0.5 ${step.completed ? 'text-pink-500' : 'text-gray-400'}`}>
                                                        {step.completed ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                                                    </div>
                                                    <span className={`text-sm ${step.completed ? 'opacity-50 line-through' : ''} ${theme === 'light' ? 'text-gray-800' : 'text-gray-200'}`}>
                                                        {step.title}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                )}

                {/* === HABIT STACKS TAB === */}
                {activeTab === 'habits' && (
                    <div className="space-y-10 animate-in fade-in slide-in-from-bottom-8 duration-700">
                        {/* Tab Intro */}
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 p-10 rounded-[3rem] bg-gradient-to-br from-pink-500/10 via-rose-500/5 to-transparent border border-pink-500/10 backdrop-blur-3xl overflow-hidden relative group">
                            <div className="absolute top-0 right-0 p-10 opacity-5 group-hover:opacity-10 transition-opacity">
                                <TrendingUp className="h-48 w-48 -mr-16 -mt-16" />
                            </div>
                            <div className="relative z-10">
                                <h2 className="text-4xl font-black italic tracking-tighter text-white uppercase mb-2">Routine Architecture</h2>
                                <p className="text-xs text-gray-400 font-black uppercase tracking-[0.3em] max-w-md leading-relaxed">Compound your growth by stacking atomic habits into unbreakable chains of execution.</p>
                            </div>
                            <button 
                                type="button"
                                onClick={async () => {
                                    const name = prompt("Enter Architecture Name (e.g. Morning Ritual):")
                                    if (!name || !name.trim()) return
                                    try {
                                        const created = await addItem(
                                            {
                                                type: "habit-stack",
                                                title: name.trim(),
                                                category: "Goals",
                                                item_metadata: {
                                                    is_habit_stack: true,
                                                    custom_type: "habit-stack",
                                                    habits: [
                                                        { trigger: "Waking up", action: "Drink 500ml water", icon: "💧" }
                                                    ],
                                                    color: "#ec4899",
                                                    streak: 0,
                                                    lastCompleted: null,
                                                    history: []
                                                }
                                            },
                                            { skipRefresh: true, throwOnError: true, silentToast: true }
                                        )
                                        if (created) {
                                            upsertSharedPlanningRecord(created)
                                            toast.success("Habit stack created")
                                        }
                                    } catch (err: any) {
                                        toast.error(err?.message || "Failed to create habit stack")
                                    }
                                }}
                                className="relative z-10 bg-pink-600 hover:bg-pink-500 text-white px-8 py-4 rounded-2xl shadow-2xl shadow-pink-900/40 transition-all hover:scale-105 active:scale-95 font-black uppercase tracking-widest text-xs flex items-center gap-2"
                            >
                                <Plus className="h-4 w-4" /> Initialize Stack
                            </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                            {habitStacks.map(stack => {
                                const stackMeta = stack.item_metadata || {}
                                const stackHabits = Array.isArray(stackMeta.habits) ? stackMeta.habits : []
                                const stackStreak = Number(stackMeta.streak || 0)
                                return (
                                <div key={stack.id} className={`group p-10 rounded-[3.5rem] border transition-all duration-500 hover:shadow-2xl relative overflow-hidden flex flex-col ${isDark ? 'bg-[#151515] border-white/5 hover:border-pink-500/30' : 'bg-white border-gray-100 shadow-xl'}`}>
                                    {/* Stability Index Background */}
                                    <div className="absolute top-0 right-0 h-1 w-full bg-white/5 overflow-hidden">
                                        <div className="h-full bg-pink-500 transition-all duration-1000" style={{ width: `${Math.min(100, stackStreak * 10)}%` }} />
                                    </div>

                                    <div className="relative z-10 flex flex-col h-full">
                                        <div className="flex justify-between items-start mb-10">
                                            <div>
                                                <div className="flex items-center gap-3 mb-4">
                                                    <span className="text-[9px] font-black uppercase px-3 py-1 rounded-full bg-pink-500 text-black tracking-widest">Active Link</span>
                                                    <span className="text-[9px] font-black uppercase px-3 py-1 rounded-full bg-white/5 text-gray-500 border border-white/5 tracking-widest">
                                                       {stackStreak} Solar Cycle Streak
                                                    </span>
                                                </div>
                                                <h3 className="text-3xl font-black italic tracking-tighter text-white uppercase group-hover:text-pink-500 transition-colors">{stack.title}</h3>
                                            </div>
                                            <div className="flex gap-1">
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const nextTitle = prompt("Rename Habit Stack:", stack.title)
                                                        if (!nextTitle || !nextTitle.trim()) return
                                                        try {
                                                            await updateItem(stack.id, { title: nextTitle.trim() }, { skipRefresh: true, throwOnError: true, silentToast: true })
                                                            upsertSharedPlanningRecord({ ...stack, title: nextTitle.trim() })
                                                            toast.success("Habit stack renamed")
                                                        } catch (err: any) {
                                                            toast.error(err?.message || "Failed to rename stack")
                                                        }
                                                    }}
                                                    className="p-3 rounded-2xl bg-white/5 hover:bg-blue-500/10 text-gray-400 hover:text-blue-400 transition-all"
                                                    title="Rename stack"
                                                >
                                                    <Pencil className="h-5 w-5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        if (!confirm("Delete this habit stack?")) return
                                                        await deleteItem(stack.id, "item", { skipRefresh: true })
                                                        removeSharedPlanningRecord(stack.id)
                                                        toast.success("Habit stack deleted")
                                                    }}
                                                    className="p-3 rounded-2xl bg-white/5 hover:bg-red-500/10 text-gray-400 hover:text-red-500 transition-all"
                                                    title="Delete stack"
                                                >
                                                    <Trash2 className="h-5 w-5" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Habit Chain */}
                                        <div className="space-y-0 flex-1 ml-4 border-l-2 border-dashed border-white/10 pl-10 pb-4">
                                            {stackHabits.map((h: any, idx: number) => (
                                                <div key={idx} className="relative py-6 group/item">
                                                    {/* Connector Dot */}
                                                    <div className="absolute -left-[3.15rem] top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-[#151515] border-2 border-white/10 flex items-center justify-center group-hover/item:border-pink-500 transition-colors z-20">
                                                        <div className={`h-2 w-2 rounded-full ${stackMeta.lastCompleted === new Date().toDateString() ? 'bg-pink-500 shadow-[0_0_10px_#ec4899]' : 'bg-white/20'}`} />
                                                    </div>
                                                    
                                                    <div className="flex items-center gap-6">
                                                        <div className="h-16 w-16 rounded-[1.5rem] bg-white/5 border border-white/10 flex items-center justify-center text-3xl group-hover/item:scale-110 transition-all shadow-2xl relative overflow-hidden">
                                                            <div className="absolute inset-0 bg-pink-500/5 opacity-0 group-hover/item:opacity-100 transition-opacity" />
                                                            {h.icon || '⚡'}
                                                        </div>
                                                        
                                                        <div className="flex-1">
                                                            <p className="text-[9px] font-black uppercase text-pink-500/60 tracking-widest mb-1">Trigger: {h.trigger}</p>
                                                            <p className="text-xl font-bold text-white uppercase tracking-tight group-hover/item:text-pink-400 transition-colors line-clamp-1">I will {h.action}</p>
                                                        </div>

                                                        <div className="flex gap-1 opacity-60 group-hover/item:opacity-100 transition-opacity">
                                                            <button 
                                                                type="button"
                                                                onClick={async () => {
                                                                    const trigger = prompt("Edit Trigger:", h.trigger)
                                                                    const action = prompt("Edit Action:", h.action)
                                                                    if (!action) return
                                                                    const newHabits = stackHabits.map((item: any, i: number) =>
                                                                        i === idx ? { ...item, trigger: trigger || item.trigger, action } : item
                                                                    )
                                                                    const nextMeta = { ...stackMeta, is_habit_stack: true, habits: newHabits }
                                                                    upsertSharedPlanningRecord({ ...stack, item_metadata: nextMeta })
                                                                    try {
                                                                        await updateItem(stack.id, { item_metadata: nextMeta }, { skipRefresh: true, throwOnError: true, silentToast: true })
                                                                        toast.success("Habit updated")
                                                                    } catch (err: any) {
                                                                        upsertSharedPlanningRecord(stack)
                                                                        toast.error(err?.message || "Failed to update habit")
                                                                    }
                                                                }}
                                                                className="p-2 text-gray-400 hover:text-white"
                                                                title="Edit habit"
                                                            >
                                                                <Pencil className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    const newHabits = stackHabits.filter((_: any, i: number) => i !== idx)
                                                                    const nextMeta = { ...stackMeta, is_habit_stack: true, habits: newHabits }
                                                                    upsertSharedPlanningRecord({ ...stack, item_metadata: nextMeta })
                                                                    try {
                                                                        await updateItem(stack.id, { item_metadata: nextMeta }, { skipRefresh: true, throwOnError: true, silentToast: true })
                                                                        toast.success("Habit removed")
                                                                    } catch (err: any) {
                                                                        upsertSharedPlanningRecord(stack)
                                                                        toast.error(err?.message || "Failed to remove habit")
                                                                    }
                                                                }}
                                                                className="p-2 text-gray-400 hover:text-red-400"
                                                                title="Remove habit"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}

                                            <button 
                                                type="button"
                                                onClick={async () => {
                                                    const trigger = prompt("After what event?")
                                                    const action = prompt("What action will you take?")
                                                    if (!trigger || !action) return
                                                    const icon = prompt("Emoji Icon?", "🔥")
                                                    const newHabits = [...stackHabits, { trigger, action, icon: icon || "🔥" }]
                                                    const nextMeta = { ...stackMeta, is_habit_stack: true, habits: newHabits }
                                                    upsertSharedPlanningRecord({ ...stack, item_metadata: nextMeta })
                                                    try {
                                                        await updateItem(stack.id, { item_metadata: nextMeta }, { skipRefresh: true, throwOnError: true, silentToast: true })
                                                        toast.success("Habit added")
                                                    } catch (err: any) {
                                                        upsertSharedPlanningRecord(stack)
                                                        toast.error(err?.message || "Failed to add habit")
                                                    }
                                                }}
                                                className="w-full mt-6 py-4 border-2 border-dashed border-white/5 rounded-3xl text-[9px] font-black uppercase tracking-[0.4em] text-gray-500 hover:text-pink-500 hover:border-pink-500/30 transition-all flex items-center justify-center gap-2"
                                            >
                                                <Plus className="h-3 w-3" /> Expand Architecture
                                            </button>
                                        </div>

                                        {/* Persistence Control */}
                                        <div className="mt-12 pt-10 border-t border-white/5 grid grid-cols-2 gap-4">
                                            <button 
                                                type="button"
                                                onClick={async () => {
                                                    const today = new Date().toDateString()
                                                    if (stackMeta.lastCompleted === today) {
                                                        toast.info("Already completed for today")
                                                        return
                                                    }
                                                    const nextMeta = {
                                                        ...stackMeta,
                                                        is_habit_stack: true,
                                                        lastCompleted: today,
                                                        streak: stackStreak + 1
                                                    }
                                                    upsertSharedPlanningRecord({ ...stack, item_metadata: nextMeta })
                                                    try {
                                                        await updateItem(stack.id, { item_metadata: nextMeta }, { skipRefresh: true, throwOnError: true, silentToast: true })
                                                        toast.success("Routine verified. Momentum +1 🔥")
                                                    } catch (err: any) {
                                                        upsertSharedPlanningRecord(stack)
                                                        toast.error(err?.message || "Failed to save streak")
                                                    }
                                                }}
                                                className="col-span-1 py-5 bg-gradient-to-r from-pink-600 to-rose-600 text-white rounded-[2rem] font-black uppercase italic tracking-tighter shadow-3xl shadow-pink-900/40 hover:scale-[1.02] active:scale-[0.98] transition-all text-[10px]"
                                            >
                                                Secure Today
                                            </button>
                                            <div className="col-span-1 p-4 rounded-[2rem] bg-white/2 border border-white/5 flex flex-col items-center justify-center">
                                                <span className="text-[8px] font-black uppercase text-gray-600 tracking-widest mb-1">Stability Index</span>
                                                <p className="text-xl font-black italic text-white tracking-tighter">
                                                    {Math.min(100, stackStreak * 8)}<span className="text-[10px] opacity-20 not-italic uppercase ml-1">%</span>
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* === HISTORY TAB === */}
                {activeTab === 'history' && (
                    <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                        {completedGoals.length === 0 ? (
                            <div className="col-span-full flex flex-col items-center justify-center pt-20 opacity-50">
                                <Trophy className="h-16 w-16 mb-4 text-yellow-600" />
                                <p className="text-gray-500">No completed goals yet. Keep going!</p>
                            </div>
                        ) : (
                            completedGoals.map(item => {
                                const steps = Array.isArray(item.item_metadata?.steps) ? item.item_metadata.steps : []
                                return (
                                <div key={item.id} className={`p-6 rounded-2xl ${glassCardStyle} border-l-4 border-l-emerald-500 space-y-4 transition-all`}>
                                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                                        <div className="flex items-start gap-4 min-w-0">
                                            <div className="p-3 bg-green-500/20 text-green-500 rounded-full shrink-0">
                                                <Trophy className="h-6 w-6" />
                                            </div>
                                            <div className="min-w-0">
                                                <h3 className={`font-bold text-lg ${theme === 'light' ? 'text-gray-900' : 'text-white'}`}>{item.title}</h3>
                                                <p className="text-xs opacity-60">
                                                    Completed on {new Date(item.item_metadata?.completedAt || item.updatedAt || Date.now()).toLocaleDateString()}
                                                    {steps.length > 0 ? ` • ${steps.filter((s: any) => s.completed).length}/${steps.length} steps` : ""}
                                                </p>
                                                {item.item_metadata?.description && (
                                                    <p className="text-sm text-gray-400 mt-1.5">{item.item_metadata.description}</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                            <div className="text-green-500 font-bold text-sm flex items-center gap-1.5 mr-1">
                                                <CheckCircle2 className="h-4 w-4" /> 100%
                                            </div>
                                            <HealthTooltip content="Move this goal back to Active Goals to continue adding steps">
                                                <button
                                                    type="button"
                                                    onClick={() => reopenGoalAsActive(item)}
                                                    className="px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                                >
                                                    <RotateCcw className="h-3.5 w-3.5" /> Reopen
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Edit goal details or add more steps (reopens as Active)">
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingGoal(item)}
                                                    className="text-gray-400 hover:text-blue-400 p-2 cursor-pointer"
                                                    title="Edit goal"
                                                >
                                                    <Pencil className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                            <HealthTooltip content="Delete completed goal from history">
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        if (item._isMock) return
                                                        if (confirm("Delete history record?")) {
                                                            await deleteItem(item.id, "item", { skipRefresh: true })
                                                            removeSharedPlanningRecord(item.id)
                                                            toast.success("Goal deleted")
                                                        }
                                                    }}
                                                    className="text-gray-400 hover:text-red-500 p-2 cursor-pointer"
                                                    title="Delete goal"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </HealthTooltip>
                                        </div>
                                    </div>

                                    {item.item_metadata?.reward && (
                                        <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
                                            <Gift className="h-4 w-4 text-amber-400 shrink-0" />
                                            <strong className="text-amber-300">Reward Unlocked:</strong>
                                            <span>{item.item_metadata.reward}</span>
                                        </div>
                                    )}

                                    {steps.length > 0 && (
                                        <div className="space-y-1.5 pt-2 border-t border-white/10">
                                            {steps.map((step: any, idx: number) => (
                                                <div
                                                    key={idx}
                                                    onClick={() => toggleStep(item, idx)}
                                                    className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/5 cursor-pointer text-xs text-gray-300"
                                                >
                                                    {step.completed ? (
                                                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                                                    ) : (
                                                        <Circle className="h-4 w-4 text-gray-400 shrink-0" />
                                                    )}
                                                    <span className={step.completed ? "line-through opacity-70" : ""}>{step.title}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                )
                            })
                        )}
                    </div>
                )}
            </div>

            {/* Modals */}
            {(showAddModal || editingGoal) && (
                <AddGoalModal
                    initialData={editingGoal}
                    onClose={() => {
                        setShowAddModal(false)
                        setEditingGoal(null)
                    }}
                    onAdd={async (data) => {
                        const created = await addItem(data, {
                            skipRefresh: true,
                            throwOnError: true,
                            silentToast: true,
                        })
                        if (!created) throw new Error("Failed to create goal. Please check your connection and try again.")
                        upsertSharedPlanningRecord(created)
                        toast.success("Goal created successfully")
                        setShowAddModal(false)
                    }}
                    onEdit={async (id, data) => {
                        const ok = await updateItem(id, data, {
                            skipRefresh: true,
                            throwOnError: true,
                            silentToast: true,
                        })
                        if (ok === false) throw new Error("Failed to save goal changes.")
                        upsertSharedPlanningRecord({ ...(editingGoal || {}), id, ...data })
                        if (data?.item_metadata?.status === "active") {
                            setActiveTab("active")
                        }
                        toast.success("Goal updated successfully")
                        setEditingGoal(null)
                    }}
                />
            )}

            {/* Lightbox */}
            {lightboxOpen && (
                <Lightbox
                    items={lightboxItems}
                    currentIndex={lightboxIndex}
                    onClose={() => setLightboxOpen(false)}
                    onNext={() => setLightboxIndex((prev) => (prev + 1) % lightboxItems.length)}
                    onPrev={() => setLightboxIndex((prev) => (prev - 1 + lightboxItems.length) % lightboxItems.length)}
                    onSelect={() => {}}
                />
            )}
        </div>
    )
}
