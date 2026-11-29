"use client"

import { useState, useRef, useEffect } from "react"
import { X, Plus, Calendar, Target, ImageIcon, Loader2, AlertCircle } from "lucide-react"
import { toast } from "sonner"
import { fetchPlanningItemDetails } from "@/lib/goals-store"

interface GoalStep {
    title: string
    completed: boolean
}

interface AddGoalModalProps {
    onClose: () => void
    onAdd: (item: any) => Promise<void>
    onEdit?: (id: string, item: any) => Promise<void>
    initialData?: any
}

export default function AddGoalModal({ onClose, onAdd, onEdit, initialData }: AddGoalModalProps) {
    const isEditing = Boolean(initialData?.id)
    const isMock = Boolean(initialData?._isMock || String(initialData?.id || "").startsWith("m"))

    const [loadingDetails, setLoadingDetails] = useState<boolean>(isEditing && !isMock && !initialData?._detailsLoaded)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [loadedBase, setLoadedBase] = useState<any>(initialData || null)

    const [title, setTitle] = useState(initialData?.title || "")
    const [description, setDescription] = useState(initialData?.item_metadata?.description || "")
    const [reward, setReward] = useState(initialData?.item_metadata?.reward || "")
    const [category, setCategory] = useState(initialData?.item_metadata?.goal_category || "Personal")
    const [status, setStatus] = useState(initialData?.item_metadata?.status || "active")
    const [deadline, setDeadline] = useState(initialData?.item_metadata?.targetDate || "")
    const [steps, setSteps] = useState<GoalStep[]>(
        Array.isArray(initialData?.item_metadata?.steps)
            ? initialData.item_metadata.steps.map((s: any) => ({
                  title: typeof s === "string" ? s : String(s?.title || ""),
                  completed: Boolean(s?.completed),
              }))
            : []
    )
    const [stepsModified, setStepsModified] = useState(false)
    const [newStep, setNewStep] = useState("")
    const [photos, setPhotos] = useState<string[]>(Array.isArray(initialData?.item_metadata?.photos) ? initialData.item_metadata.photos : [])

    const [uploading, setUploading] = useState(false)
    const [saving, setSaving] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)

    // On-demand detail loader for Edit Goal modal (blocks Save until loaded)
    useEffect(() => {
        if (!isEditing || isMock || !initialData?.id) return
        let mounted = true
        setLoadingDetails(true)
        setLoadError(null)

        fetchPlanningItemDetails(initialData.id)
            .then((full) => {
                if (!mounted) return
                if (full) {
                    setLoadedBase(full)
                    const meta = full.item_metadata || {}
                    setTitle(full.title || "")
                    setDescription(meta.description || "")
                    setReward(meta.reward || "")
                    setCategory(meta.goal_category || "Personal")
                    setStatus(meta.status || "active")
                    setDeadline(meta.targetDate || "")
                    setSteps(
                        Array.isArray(meta.steps)
                            ? meta.steps.map((s: any) => ({
                                  title: typeof s === "string" ? s : String(s?.title || ""),
                                  completed: Boolean(s?.completed),
                              }))
                            : []
                    )
                    setPhotos(Array.isArray(meta.photos) ? meta.photos : [])
                }
            })
            .catch((err: any) => {
                if (!mounted) return
                setLoadError(err?.message || "Failed to load goal details")
            })
            .finally(() => {
                if (mounted) setLoadingDetails(false)
            })

        return () => {
            mounted = false
        }
    }, [isEditing, isMock, initialData?.id])

    const handleAddStep = () => {
        const trimmed = newStep.trim()
        if (!trimmed) return
        setSteps((prev) => [...prev, { title: trimmed, completed: false }])
        setNewStep("")
        setStepsModified(true)
        if (status === "completed") setStatus("active")
    }

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        if (file.size > 5000000) {
            toast.error("File is too large. Please resize to under 5MB.")
            return
        }

        setUploading(true)
        const reader = new FileReader()
        reader.onloadend = () => {
            const base64String = reader.result as string
            setPhotos((prev) => [...prev, base64String])
            setUploading(false)
        }
        reader.onerror = () => {
            toast.error("Failed to read file")
            setUploading(false)
        }
        reader.readAsDataURL(file)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (saving || loadingDetails) return
        setSubmitError(null)

        if (isMock) {
            setSubmitError("Demo goals are read-only. Turn off Demo Mode or create a real goal.")
            return
        }

        const trimmedTitle = title.trim()
        if (!trimmedTitle) {
            setSubmitError("Please enter a goal title.")
            toast.error("Please enter a goal title.")
            return
        }

        // Auto-add pending step if user typed one without clicking Add
        const finalSteps: GoalStep[] = [...steps]
        let didModifySteps = stepsModified
        if (newStep.trim()) {
            finalSteps.push({ title: newStep.trim(), completed: false })
            didModifySteps = true
        }

        // If user added, edited, or deleted any step, ensure the goal is shown as Active
        // unless every single step is completed AND status was explicitly set to completed.
        const hasUncheckedStep = finalSteps.some((s) => !s.completed)
        let resolvedStatus = status
        if (didModifySteps) {
            resolvedStatus = hasUncheckedStep || finalSteps.length === 0 ? "active" : status === "completed" ? "completed" : "active"
        } else if (hasUncheckedStep && resolvedStatus === "completed") {
            resolvedStatus = "active"
        }

        const baseMeta = loadedBase?.item_metadata || initialData?.item_metadata || {}
        const metadata = {
            ...baseMeta,
            is_goal: true,
            description: description.trim(),
            reward: reward.trim(),
            goal_category: category,
            status: resolvedStatus,
            completedAt: resolvedStatus === "completed" ? baseMeta.completedAt || new Date().toISOString() : null,
            targetDate: deadline,
            steps: finalSteps,
            photos,
        }

        setSaving(true)
        try {
            if (isEditing && onEdit) {
                await onEdit(initialData.id, {
                    title: trimmedTitle,
                    category: "Goals",
                    type: "note",
                    item_metadata: metadata,
                })
            } else {
                await onAdd({
                    title: trimmedTitle,
                    category: "Goals",
                    type: "note",
                    item_metadata: metadata,
                })
            }
        } catch (err: any) {
            const msg = err?.message || "Failed to save goal"
            setSubmitError(msg)
            toast.error(msg)
            // Never clear or close the form on failure
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
            <form
                onSubmit={handleSubmit}
                className="bg-[#1e1e1e] border border-white/10 w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh]"
            >
                {/* Header */}
                <div className="p-6 border-b border-white/10 flex justify-between items-center bg-[#252525] rounded-t-2xl">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-orange-500/20 rounded-lg">
                            <Target className="h-6 w-6 text-orange-500" />
                        </div>
                        <h2 className="text-xl font-bold text-white">{isEditing ? "Edit Goal" : "Goal Planner"}</h2>
                    </div>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
                        <X className="h-6 w-6" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 overflow-y-auto space-y-6 custom-scrollbar">
                    {loadingDetails ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-3 text-gray-400">
                            <Loader2 className="h-8 w-8 animate-spin text-pink-500" />
                            <p className="text-sm font-medium">Loading full goal details...</p>
                        </div>
                    ) : loadError ? (
                        <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-sm flex items-center gap-2">
                            <AlertCircle className="h-5 w-5 shrink-0" />
                            <span>{loadError}</span>
                        </div>
                    ) : (
                        <>
                            {submitError && (
                                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs flex items-center gap-2">
                                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                                    <span>{submitError}</span>
                                </div>
                            )}

                            <div className="space-y-4">
                                {/* Title */}
                                <div>
                                    <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Goal Title *</label>
                                    <input
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                        placeholder="Enter goal title"
                                        className="w-full bg-[#151515] border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-orange-500 transition-colors"
                                    />
                                </div>

                                {/* Desc */}
                                <div>
                                    <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Description</label>
                                    <textarea
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Enter goal description"
                                        className="w-full bg-[#151515] border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-orange-500 h-24 resize-none transition-colors"
                                    />
                                </div>

                                {/* Reward when completed */}
                                <div>
                                    <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-2">Reward When Completed</label>
                                    <input
                                        value={reward}
                                        onChange={(e) => setReward(e.target.value)}
                                        placeholder="e.g. Celebrate with dinner out, weekend getaway, new gear..."
                                        className="w-full bg-[#151515] border border-amber-500/20 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-amber-500 transition-colors"
                                    />
                                </div>

                                {/* Cat, Status & Deadline */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Category</label>
                                        <select
                                            value={category}
                                            onChange={(e) => setCategory(e.target.value)}
                                            className="w-full bg-[#151515] border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-orange-500 transition-colors"
                                        >
                                            <option value="Personal">Personal</option>
                                            <option value="Career">Career</option>
                                            <option value="Health">Health</option>
                                            <option value="Financial">Financial</option>
                                            <option value="Travel">Travel</option>
                                            <option value="Educational">Educational</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Status</label>
                                        <select
                                            value={status}
                                            onChange={(e) => setStatus(e.target.value)}
                                            className="w-full bg-[#151515] border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-orange-500 transition-colors"
                                        >
                                            <option value="active">Active</option>
                                            <option value="paused">Paused</option>
                                            <option value="completed">Completed</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Deadline</label>
                                        <div className="relative">
                                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                                            <input
                                                type="date"
                                                value={deadline}
                                                onChange={(e) => setDeadline(e.target.value)}
                                                className="w-full bg-[#151515] border border-white/10 rounded-lg pl-10 pr-4 py-3 text-white focus:outline-none focus:border-orange-500 transition-colors"
                                                style={{ colorScheme: "dark" }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Steps */}
                            <div>
                                <div className="flex justify-between items-center mb-2">
                                    <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Steps</label>
                                    <span className="text-xs text-gray-400">{steps.length} step(s)</span>
                                </div>

                                <div className="flex gap-2 mb-3">
                                    <input
                                        value={newStep}
                                        onChange={(e) => setNewStep(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault()
                                                handleAddStep()
                                            }
                                        }}
                                        placeholder="Add a step"
                                        className="flex-1 bg-[#151515] border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-orange-500 transition-colors"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleAddStep}
                                        className="px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-lg font-medium flex items-center transition-colors"
                                    >
                                        <Plus className="h-5 w-5" /> Add
                                    </button>
                                </div>

                                <div className="space-y-2">
                                    {steps.length === 0 && <p className="text-sm text-gray-500 italic">No steps added yet.</p>}
                                    {steps.map((step, idx) => (
                                        <div key={idx} className="flex items-center gap-3 p-3 bg-white/5 rounded-lg border border-white/5 group">
                                            <input
                                                type="checkbox"
                                                checked={step.completed}
                                                onChange={() => {
                                                    setStepsModified(true)
                                                    setSteps((prev) =>
                                                        prev.map((s, i) => (i === idx ? { ...s, completed: !s.completed } : s))
                                                    )
                                                }}
                                                className="h-4 w-4 rounded accent-pink-500 cursor-pointer"
                                            />
                                            <input
                                                value={step.title}
                                                onChange={(e) => {
                                                    setStepsModified(true)
                                                    if (status === "completed") setStatus("active")
                                                    setSteps((prev) =>
                                                        prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s))
                                                    )
                                                }}
                                                className={`text-sm flex-1 bg-transparent border-none outline-none ${step.completed ? "line-through text-gray-500" : "text-white"}`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setStepsModified(true)
                                                    if (status === "completed") setStatus("active")
                                                    setSteps((prev) => prev.filter((_, i) => i !== idx))
                                                }}
                                                className="opacity-60 group-hover:opacity-100 text-gray-500 hover:text-red-500 transition-all p-1"
                                                title="Remove step"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Photos */}
                            <div>
                                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Photos &amp; Inspiration</label>
                                <input
                                    type="file"
                                    accept="image/*"
                                    ref={fileInputRef}
                                    onChange={handleImageUpload}
                                    className="hidden"
                                />
                                <div className="grid grid-cols-4 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        disabled={uploading}
                                        className="aspect-square flex flex-col items-center justify-center gap-2 bg-[#151515] border border-white/10 hover:bg-white/5 rounded-xl transition-colors border-dashed"
                                    >
                                        {uploading ? <Loader2 className="h-6 w-6 animate-spin text-orange-500" /> : <ImageIcon className="h-6 w-6 text-gray-400" />}
                                        <span className="text-xs text-gray-500">Upload</span>
                                    </button>

                                    {photos.map((photo, idx) => (
                                        <div key={idx} className="relative aspect-square rounded-xl overflow-hidden group border border-white/10">
                                            <img src={photo} alt="Preview" className="w-full h-full object-cover" />
                                            <button
                                                type="button"
                                                onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                                                className="absolute top-1 right-1 p-1 bg-black/50 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-500"
                                            >
                                                <X className="h-3 w-3" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="p-6 border-t border-white/10 bg-[#252525] rounded-b-2xl flex items-center gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className="px-5 py-3.5 bg-white/5 hover:bg-white/10 text-gray-300 rounded-xl font-semibold text-sm transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={saving || loadingDetails || Boolean(loadError)}
                        className="flex-1 py-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold text-base shadow-lg shadow-indigo-500/20 transition-all inline-flex items-center justify-center gap-2"
                    >
                        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                        {loadingDetails
                            ? "Loading..."
                            : saving
                              ? "Saving..."
                              : isEditing
                                ? "Save Changes"
                                : "Create Goal"}
                    </button>
                </div>
            </form>
        </div>
    )
}
