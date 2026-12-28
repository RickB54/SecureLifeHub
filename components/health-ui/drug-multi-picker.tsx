"use client"

import React, { useMemo, useState } from "react"
import { Search, Plus, X, Pill, Check, Eye, EyeOff } from "lucide-react"
import { HealthTooltip } from "./health-tooltip"
import { VoiceInputButton } from "./voice-input-button"
import { MedicationDidYouMean } from "./medication-did-you-mean"
import {
  RX_IMPORT_PRESET_GROUPS,
  isPresetMatchingSavedMed,
  normalizeMedBaseName,
} from "@/lib/med-interactions"
import { getMedCategory } from "@/lib/medication-export"
import {
  countVisibleMeds,
  isMedShownOnMedsPage,
  type MedVisibilityMap,
} from "@/lib/med-visibility"

export interface PickedDrugItem {
  id: string
  name: string
  genericName?: string
  dosage?: string
  frequency?: string
  purpose?: string
  category?: string
  pillShape?: string
  pillColor?: string
  source: "saved" | "preset" | "typed"
  savedMedId?: string
}

interface DrugMultiPickerProps {
  medRecords: any[]
  picked: PickedDrugItem[]
  onChange: (next: PickedDrugItem[]) => void
  placeholder?: string
  emptyHint?: string
  compact?: boolean
  /** Enables the second "Show on Meds page" column (Pick Drugs modal) */
  showVisibilityColumn?: boolean
  visibilityMap?: MedVisibilityMap
  onToggleMedVisibility?: (med: any, nextVisible: boolean) => void
  onBulkMedVisibility?: (meds: any[], nextVisible: boolean, groupLabel: string) => void
  onBulkPick?: (items: PickedDrugItem[], select: boolean, groupLabel: string) => void
  /** When true, the list fills its flex parent and scrolls independently */
  fillHeight?: boolean
}

export function DrugMultiPicker({
  medRecords,
  picked,
  onChange,
  placeholder = "Search saved meds, presets, or type/dictate any drug (e.g. warfarin)...",
  emptyHint = "Pick 2 or more drugs from your list, Rx Import presets, or type/dictate any drug name.",
  compact = false,
  showVisibilityColumn = false,
  visibilityMap = {},
  onToggleMedVisibility,
  onBulkMedVisibility,
  onBulkPick,
  fillHeight = false,
}: DrugMultiPickerProps) {
  const [query, setQuery] = useState("")

  const pickedIdSet = useMemo(() => new Set(picked.map((p) => p.id)), [picked])
  const pickedNormSet = useMemo(
    () => new Set(picked.map((p) => normalizeMedBaseName(p.name))),
    [picked]
  )

  const savedOptions = useMemo<PickedDrugItem[]>(() => {
    return (medRecords || []).map((m) => ({
      id: m.id,
      name: m.title,
      genericName: m.item_metadata?.genericName,
      dosage: m.item_metadata?.dosage,
      frequency: m.item_metadata?.frequency,
      purpose: m.item_metadata?.purpose,
      category: getMedCategory(m),
      pillShape: m.item_metadata?.pillShape,
      pillColor: m.item_metadata?.pillColor,
      source: "saved" as const,
      savedMedId: m.id,
    }))
  }, [medRecords])

  const presetOptions = useMemo<PickedDrugItem[]>(() => {
    const out: PickedDrugItem[] = []
    for (const g of RX_IMPORT_PRESET_GROUPS) {
      for (const p of g.meds) {
        const matchesSaved = (medRecords || []).some((m) =>
          isPresetMatchingSavedMed(p.name, m.title, m.item_metadata?.genericName)
        )
        if (matchesSaved) continue
        out.push({
          id: `preview::${g.id}::${p.name}`,
          name: p.name,
          dosage: p.dosage,
          frequency: p.frequency,
          purpose: p.purpose,
          category: g.label,
          pillShape: p.shape,
          pillColor: p.color,
          source: "preset",
        })
      }
    }
    return out
  }, [medRecords])

  const q = query.trim().toLowerCase()

  const filteredSaved = useMemo(() => {
    if (!q) return savedOptions
    return savedOptions.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.genericName || "").toLowerCase().includes(q) ||
        (o.category || "").toLowerCase().includes(q)
    )
  }, [savedOptions, q])

  const filteredPresets = useMemo(() => {
    if (!q) return presetOptions
    return presetOptions.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.purpose || "").toLowerCase().includes(q) ||
        (o.category || "").toLowerCase().includes(q)
    )
  }, [presetOptions, q])

  const toggleItem = (item: PickedDrugItem) => {
    if (pickedIdSet.has(item.id)) {
      onChange(picked.filter((p) => p.id !== item.id))
    } else {
      onChange([...picked, item])
    }
  }

  const addTypedDrug = (rawName: string, genericName?: string) => {
    const clean = rawName.trim()
    if (!clean) return
    const norm = normalizeMedBaseName(clean)
    if (!norm || pickedNormSet.has(norm)) {
      setQuery("")
      return
    }
    // Prefer matching saved med or preset if exact name matches
    const matchSaved = savedOptions.find(
      (s) => isPresetMatchingSavedMed(clean, s.name, s.genericName)
    )
    if (matchSaved) {
      if (!pickedIdSet.has(matchSaved.id)) onChange([...picked, matchSaved])
      setQuery("")
      return
    }
    const matchPreset = presetOptions.find(
      (p) => normalizeMedBaseName(p.name) === norm
    )
    if (matchPreset) {
      if (!pickedIdSet.has(matchPreset.id)) onChange([...picked, matchPreset])
      setQuery("")
      return
    }
    const newItem: PickedDrugItem = {
      id: `typed::${norm}`,
      name: clean,
      genericName: genericName || undefined,
      frequency: "As directed",
      category: "Custom",
      source: "typed",
    }
    onChange([...picked, newItem])
    setQuery("")
  }

  const removeItem = (id: string) => {
    onChange(picked.filter((p) => p.id !== id))
  }

  const savedById = useMemo(() => {
    const map = new Map<string, any>()
    for (const m of medRecords || []) {
      if (m?.id) map.set(m.id, m)
    }
    return map
  }, [medRecords])

  const filteredSavedRawMeds = useMemo(
    () =>
      filteredSaved
        .map((o) => savedById.get(o.savedMedId || o.id))
        .filter((m): m is any => Boolean(m)),
    [filteredSaved, savedById]
  )

  const savedVisCounts = useMemo(
    () => countVisibleMeds(filteredSavedRawMeds, visibilityMap),
    [filteredSavedRawMeds, visibilityMap]
  )

  const handleBulkPickGroup = (items: PickedDrugItem[], select: boolean, label: string) => {
    if (onBulkPick) {
      onBulkPick(items, select, label)
      return
    }
    if (select) {
      const merged = new Map<string, PickedDrugItem>()
      for (const p of picked) merged.set(p.id, p)
      for (const it of items) merged.set(it.id, it)
      onChange(Array.from(merged.values()))
    } else {
      const dropIds = new Set(items.map((it) => it.id))
      onChange(picked.filter((p) => !dropIds.has(p.id)))
    }
  }

  return (
    <div className={fillHeight ? "flex flex-col min-h-0 flex-1 space-y-2" : "space-y-2.5"}>
      {/* Search + Voice input + Add typed drug */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim()) {
                e.preventDefault()
                addTypedDrug(query)
              }
            }}
            placeholder={placeholder}
            aria-label="Search or type a medication name"
            className="w-full h-9 pl-8 pr-10 bg-[#141418] border border-white/15 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
            <VoiceInputButton
              fieldLabel="Medication name"
              tooltipOverride="Dictate a medication name to search or add"
              onTranscript={(txt) => setQuery((prev) => (prev ? `${prev} ${txt}` : txt).trim())}
            />
          </div>
        </div>
        {query.trim().length >= 2 && (
          <HealthTooltip content={`Add "${query.trim()}" as a custom drug`}>
            <button
              type="button"
              onClick={() => addTypedDrug(query)}
              className="h-9 px-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </HealthTooltip>
        )}
      </div>

      {/* Existing NLM RxNorm "Did you mean...?" matcher when typing/dictating >= 3 chars */}
      {query.trim().length >= 3 && (
        <MedicationDidYouMean
          query={query}
          compact
          onSelectSuggestion={(sug) => addTypedDrug(sug.displayName || sug.genericName, sug.genericName)}
          onSpokenTerm={(spoken) => setQuery(spoken)}
        />
      )}

      {/* Picked drugs chips */}
      {picked.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {picked.map((item) => (
            <span
              key={item.id}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${
                item.source === "saved"
                  ? "bg-purple-500/20 border-purple-500/40 text-purple-100"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-200"
              }`}
            >
              <Pill className="h-3 w-3 shrink-0 opacity-75" />
              <span className="max-w-[160px] truncate">{item.name}</span>
              {item.source !== "saved" && (
                <span className="text-[10px] opacity-75">(Preview)</span>
              )}
              <button
                type="button"
                onClick={() => removeItem(item.id)}
                aria-label={`Remove ${item.name}`}
                className="ml-0.5 hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <HealthTooltip content="Clear all picked drugs">
            <button
              type="button"
              onClick={() => onChange([])}
              className="px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-300 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </HealthTooltip>
        </div>
      ) : (
        <p className="text-[11px] text-gray-400">{emptyHint}</p>
      )}

      {/* Hidden-is-not-paused reminder when Show column is active */}
      {showVisibilityColumn && (
        <div className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-400/25 text-[11px] text-sky-200 flex items-center gap-2 shrink-0">
          <EyeOff className="h-3.5 w-3.5 text-sky-300 shrink-0" />
          <span>
            <strong>Hidden is not paused:</strong> hidden meds keep reminders, alarms, Pill Box placement, interaction checks, Quick Reference, visit lists, and exports.
          </span>
        </div>
      )}

      {/* Scrollable pickable list: Saved meds + Rx Import presets */}
      <div
        className={`${
          fillHeight
            ? "flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
            : compact
              ? "max-h-44 overflow-y-auto overflow-x-hidden"
              : "max-h-56 overflow-y-auto overflow-x-hidden"
        } custom-scrollbar rounded-lg border border-white/10 bg-black/25`}
      >
        {showVisibilityColumn && (
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#1e1e26] border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-gray-300">
            <span className="truncate">Medication</span>
            <div className="flex items-center gap-2 shrink-0">
              <HealthTooltip content="Temporarily focus List, Timeline, Check interactions, and Print/Export on only picked drugs">
                <span className="w-[54px] text-center text-purple-300">Pick</span>
              </HealthTooltip>
              <HealthTooltip content="Show or hide this saved medication on the Meds page. Hidden meds keep alarms, Pill Box, and exports.">
                <span className="w-[54px] sm:w-[116px] text-center text-emerald-300">
                  <span className="sm:hidden">Show</span>
                  <span className="hidden sm:inline">Show on Meds page</span>
                </span>
              </HealthTooltip>
            </div>
          </div>
        )}

        <div className="p-1.5 space-y-2">
        {filteredSaved.length > 0 && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300/90">
                  My Current Meds ({filteredSaved.length})
                </span>
                {showVisibilityColumn && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold text-emerald-200">
                    {savedVisCounts.shown} of {savedVisCounts.total} shown
                  </span>
                )}
              </div>
              {showVisibilityColumn && (
                <div className="flex items-center gap-2 text-[10px] shrink-0">
                  <div className="w-[54px] flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleBulkPickGroup(filteredSaved, true, "My Current Meds")}
                      title="Pick all saved meds"
                      className="text-purple-300 hover:text-purple-100 underline cursor-pointer"
                    >
                      All
                    </button>
                    <span className="text-gray-600">/</span>
                    <button
                      type="button"
                      onClick={() => handleBulkPickGroup(filteredSaved, false, "My Current Meds")}
                      title="Clear picked saved meds"
                      className="text-gray-400 hover:text-white underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="w-[54px] sm:w-[116px] flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onBulkMedVisibility?.(filteredSavedRawMeds, true, "My Current Meds")
                      }
                      title="Show all saved meds on Meds page"
                      className="text-emerald-300 hover:text-emerald-100 underline cursor-pointer"
                    >
                      Select all
                    </button>
                    <span className="text-gray-600">/</span>
                    <button
                      type="button"
                      onClick={() =>
                        onBulkMedVisibility?.(filteredSavedRawMeds, false, "My Current Meds")
                      }
                      title="Hide all saved meds from Meds page"
                      className="text-gray-400 hover:text-white underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-0.5">
              {filteredSaved.map((item) => {
                const selected = pickedIdSet.has(item.id)
                const rawMed = savedById.get(item.savedMedId || item.id)
                const isShown = showVisibilityColumn
                  ? isMedShownOnMedsPage(rawMed, visibilityMap)
                  : true

                if (!showVisibilityColumn) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleItem(item)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs text-left transition-colors cursor-pointer ${
                        selected
                          ? "bg-purple-500/25 text-white"
                          : "text-gray-200 hover:bg-white/5"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-3.5 w-3.5 rounded border inline-flex items-center justify-center shrink-0 ${
                            selected
                              ? "bg-purple-600 border-purple-500 text-white"
                              : "border-white/25"
                          }`}
                        >
                          {selected && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="truncate font-medium">{item.name}</span>
                        {item.dosage && (
                          <span className="text-[11px] text-gray-400 shrink-0">{item.dosage}</span>
                        )}
                      </span>
                      {item.category && (
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-gray-300 shrink-0 max-w-[110px] truncate">
                          {item.category}
                        </span>
                      )}
                    </button>
                  )
                }

                return (
                  <div
                    key={item.id}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs transition-colors ${
                      selected
                        ? "bg-purple-500/20 text-white"
                        : isShown
                          ? "text-gray-200 hover:bg-white/5"
                          : "text-gray-400 bg-white/[0.015] opacity-80 hover:bg-white/5"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(item)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <span className="font-semibold break-words leading-snug">{item.name}</span>
                        {item.dosage && (
                          <span className="text-[11px] text-gray-400 break-words">{item.dosage}</span>
                        )}
                        {item.category && (
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-gray-300 break-words">
                            {item.category}
                          </span>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="w-[54px] flex justify-center">
                        <HealthTooltip content={selected ? `Remove ${item.name} from Pick` : `Pick ${item.name}`}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={selected}
                            aria-label={`Pick ${item.name}`}
                            onClick={() => toggleItem(item)}
                            className={`h-5 w-5 rounded border inline-flex items-center justify-center cursor-pointer ${
                              selected
                                ? "bg-purple-600 border-purple-400 text-white"
                                : "border-white/30 bg-black/30 hover:border-purple-400"
                            }`}
                          >
                            {selected && <Check className="h-3.5 w-3.5" />}
                          </button>
                        </HealthTooltip>
                      </div>
                      <div className="w-[54px] sm:w-[116px] flex justify-center">
                        <HealthTooltip
                          content={
                            isShown
                              ? `Shown on Meds page — click to hide ${item.name} (alarms & Pill Box stay active)`
                              : `Hidden from Meds page — click to show ${item.name}`
                          }
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isShown}
                            aria-label={`Show ${item.name} on Meds page`}
                            onClick={() => rawMed && onToggleMedVisibility?.(rawMed, !isShown)}
                            className={`h-5 w-5 rounded border inline-flex items-center justify-center cursor-pointer ${
                              isShown
                                ? "bg-emerald-600 border-emerald-400 text-white"
                                : "border-white/30 bg-black/30 hover:border-emerald-400 text-gray-400"
                            }`}
                          >
                            {isShown ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 opacity-60" />}
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {filteredPresets.length > 0 && (
          <div className={filteredSaved.length > 0 ? "pt-1.5 border-t border-white/10" : ""}>
            <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
                From Rx Import ({filteredPresets.length})
              </span>
              {showVisibilityColumn && (
                <div className="flex items-center gap-2 text-[10px] shrink-0">
                  <div className="w-[54px] flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleBulkPickGroup(filteredPresets, true, "From Rx Import")}
                      className="text-amber-300 hover:text-amber-100 underline cursor-pointer"
                    >
                      All
                    </button>
                    <span className="text-gray-600">/</span>
                    <button
                      type="button"
                      onClick={() => handleBulkPickGroup(filteredPresets, false, "From Rx Import")}
                      className="text-gray-400 hover:text-white underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <span className="w-[54px] sm:w-[116px] text-center text-[9px] text-gray-500">
                    —
                  </span>
                </div>
              )}
            </div>
            <div className="space-y-0.5">
              {filteredPresets.map((item) => {
                const selected = pickedIdSet.has(item.id)
                if (!showVisibilityColumn) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleItem(item)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs text-left transition-colors cursor-pointer ${
                        selected
                          ? "bg-amber-500/20 text-amber-100"
                          : "text-gray-300 hover:bg-white/5"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-3.5 w-3.5 rounded border inline-flex items-center justify-center shrink-0 ${
                            selected
                              ? "bg-amber-500 border-amber-400 text-black"
                              : "border-white/25"
                          }`}
                        >
                          {selected && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="truncate">{item.name}</span>
                        {item.dosage && (
                          <span className="text-[11px] text-gray-400 shrink-0">{item.dosage}</span>
                        )}
                      </span>
                      {item.category && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] text-amber-200 shrink-0 max-w-[115px] truncate">
                          {item.category}
                        </span>
                      )}
                    </button>
                  )
                }

                return (
                  <div
                    key={item.id}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs ${
                      selected
                        ? "bg-amber-500/20 text-amber-100"
                        : "text-gray-300 hover:bg-white/5"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(item)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <span className="break-words">{item.name}</span>
                        {item.dosage && (
                          <span className="text-[11px] text-gray-400 break-words">{item.dosage}</span>
                        )}
                        {item.category && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] text-amber-200 break-words">
                            {item.category}
                          </span>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="w-[54px] flex justify-center">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={selected}
                          aria-label={`Pick ${item.name}`}
                          onClick={() => toggleItem(item)}
                          className={`h-5 w-5 rounded border inline-flex items-center justify-center cursor-pointer ${
                            selected
                              ? "bg-amber-500 border-amber-400 text-black"
                              : "border-white/30 bg-black/30 hover:border-amber-400"
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <div className="w-[54px] sm:w-[116px] text-center">
                        <span className="text-[9px] leading-tight text-gray-500 inline-block">
                          Add to my meds first
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {filteredSaved.length === 0 && filteredPresets.length === 0 && (
          <div className="px-2 py-3 text-center text-xs text-gray-400">
            No saved or preset match. Press <strong>Enter</strong> or tap <strong>+ Add</strong> to add{" "}
            <span className="text-purple-300 font-semibold">&ldquo;{query.trim()}&rdquo;</span>.
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
