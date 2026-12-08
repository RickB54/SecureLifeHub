"use client"

import { useState, useMemo } from "react"
import { FileJson, FileSpreadsheet, FileText, Download, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react"
import { saveAs } from "file-saver"
import { toast } from "sonner"
import {
    ALL_REGISTRY_MODULES,
    MODULE_REGISTRY_GROUPS,
    buildModulesExportBundle,
} from "@/lib/module-registry"
import { handleExport, getRecordsForItem } from "@/lib/export-utils"
import { ModuleIcon } from "@/components/module-icon"

interface ExportDataProps {
    records: any[]
    theme: string
}

export default function ExportData({ records, theme }: ExportDataProps) {
    const exportableGroups = useMemo(
        () =>
            MODULE_REGISTRY_GROUPS.map((g) => ({
                ...g,
                items: g.items.filter((i) => i.exportable),
            })).filter((g) => g.items.length > 0),
        []
    )

    const allExportableIds = useMemo(
        () => ALL_REGISTRY_MODULES.filter((m) => m.exportable).map((m) => m.id),
        []
    )

    // All exportable modules ticked by default
    const [selectedIds, setSelectedIds] = useState<string[]>(allExportableIds)
    const [isExpanded, setIsExpanded] = useState(false)
    const [includeSSPaperwork, setIncludeSSPaperwork] = useState(false)
    const [includeSSSensitive, setIncludeSSSensitive] = useState(false)

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

    const toggleModule = (id: string) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        )
    }

    const toggleGroup = (groupIds: string[]) => {
        const allChecked = groupIds.every((id) => selectedSet.has(id))
        if (allChecked) {
            setSelectedIds((prev) => prev.filter((id) => !groupIds.includes(id)))
        } else {
            setSelectedIds((prev) => Array.from(new Set([...prev, ...groupIds])))
        }
    }

    const handleExportSelectedBundle = () => {
        if (selectedIds.length === 0) {
            toast.error("Select at least one module to export.")
            return
        }
        const bundle = buildModulesExportBundle(selectedIds, records, {
            includeSSPaperwork,
            includeSSSensitive,
        })
        const dateStamp = new Date().toISOString().slice(0, 10)
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" })
        saveAs(blob, `SecureLifeHub_Export_${dateStamp}.json`)
        toast.success(`Exported ${selectedIds.length} module(s) (OAuth tokens & secrets excluded).`)
    }

    return (
        <div className={`space-y-4 ${theme === "light" ? "text-gray-800" : "text-gray-100"}`}>
            <div
                className={`flex items-center gap-3 cursor-pointer p-3 rounded-2xl transition-all ${
                    theme === "light" ? "hover:bg-gray-100 bg-orange-50" : "hover:bg-white/5 bg-white/5"
                }`}
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <div
                    className={`p-3 rounded-2xl ${
                        theme === "light" ? "bg-orange-500 text-white shadow-lg shadow-orange-200" : "bg-orange-500/20 text-orange-400"
                    }`}
                >
                    <Download className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                    <h2 className="text-base font-black uppercase tracking-tighter">Export Vault Modules</h2>
                    <p className={`text-[11px] font-medium leading-tight ${theme === "light" ? "text-gray-500" : "text-gray-400"}`}>
                        {selectedIds.length} of {allExportableIds.length} modules selected &bull; Excludes OAuth tokens &amp; API keys.
                    </p>
                </div>
                <div className={`p-2 rounded-full ${theme === "light" ? "bg-gray-200" : "bg-white/10"}`}>
                    {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </div>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                    type="button"
                    onClick={handleExportSelectedBundle}
                    className="flex-1 py-3 px-4 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                    <Download className="h-4 w-4" />
                    Export Selected ({selectedIds.length})
                </button>
                <button
                    type="button"
                    onClick={() =>
                        setSelectedIds(selectedIds.length === allExportableIds.length ? [] : allExportableIds)
                    }
                    className="py-3 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold uppercase tracking-wider text-gray-300 cursor-pointer"
                >
                    {selectedIds.length === allExportableIds.length ? "Clear all" : "Select all"}
                </button>
            </div>

            <div className="flex items-center gap-2 text-[10px] text-emerald-400/90 px-1">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>OAuth tokens (user_google_tokens), API keys, and secrets are never included in exports.</span>
            </div>

            <div className="flex flex-wrap items-center gap-3 px-1 text-[11px] text-amber-300/90">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={includeSSPaperwork}
                        onChange={(e) => setIncludeSSPaperwork(e.target.checked)}
                        className="rounded accent-pink-500 cursor-pointer"
                    />
                    <span>Include Social Security Paperwork</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={includeSSSensitive}
                        onChange={(e) => setIncludeSSSensitive(e.target.checked)}
                        className="rounded accent-pink-500 cursor-pointer"
                    />
                    <span>Include sensitive SS reference/ID numbers</span>
                </label>
            </div>

            {isExpanded && (
                <div className="space-y-4 pt-2 animate-in fade-in slide-in-from-top-2 duration-200 max-h-[460px] overflow-y-auto pr-1 custom-scrollbar">
                    {exportableGroups.map((group) => {
                        const groupIds = group.items.map((i) => i.id)
                        const allGroupChecked = groupIds.every((id) => selectedSet.has(id))
                        return (
                            <div
                                key={group.id}
                                className={`rounded-2xl border p-3 space-y-2.5 ${
                                    theme === "light" ? "bg-gray-50 border-gray-200" : "bg-black/30 border-white/10"
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                                    <span className="text-[11px] font-black uppercase tracking-widest text-gray-300">
                                        {group.title}
                                    </span>
                                    <label className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-400 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={allGroupChecked}
                                            onChange={() => toggleGroup(groupIds)}
                                            className="rounded accent-pink-500 cursor-pointer"
                                        />
                                        <span>Select all</span>
                                    </label>
                                </div>

                                <div className="space-y-1.5">
                                    {group.items.map((item) => {
                                        const checked = selectedSet.has(item.id)
                                        const itemCount = getRecordsForItem(item.id, records).length
                                        return (
                                            <div
                                                key={item.id}
                                                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                                                    theme === "light"
                                                        ? "bg-white border-gray-200"
                                                        : "bg-white/[0.03] border-white/5 hover:border-white/10"
                                                }`}
                                            >
                                                <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => toggleModule(item.id)}
                                                        className="rounded accent-pink-500 cursor-pointer shrink-0"
                                                    />
                                                    <ModuleIcon id={item.id} size={18} dimmed={!checked} />
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold truncate">{item.label}</div>
                                                        <div className="text-[10px] text-gray-500">{itemCount} vault records</div>
                                                    </div>
                                                </label>

                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleExport(e, item, records, "json")}
                                                        className="p-1.5 rounded-lg text-gray-500 hover:bg-blue-500/10 hover:text-blue-400 transition-all cursor-pointer"
                                                        title={`Export ${item.label} JSON`}
                                                    >
                                                        <FileJson className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleExport(e, item, records, "csv")}
                                                        className="p-1.5 rounded-lg text-gray-500 hover:bg-green-500/10 hover:text-green-400 transition-all cursor-pointer"
                                                        title={`Export ${item.label} CSV`}
                                                    >
                                                        <FileSpreadsheet className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleExport(e, item, records, "pdf")}
                                                        className="p-1.5 rounded-lg text-gray-500 hover:bg-red-500/10 hover:text-red-400 transition-all cursor-pointer"
                                                        title={`Export ${item.label} PDF`}
                                                    >
                                                        <FileText className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
