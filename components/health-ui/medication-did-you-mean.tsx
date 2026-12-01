"use client"

import React, { useEffect, useState } from "react"
import { AlertTriangle, Loader2, Pill, Sparkles } from "lucide-react"
import {
  fetchMedicationSuggestions,
  type RxNormDrugSuggestion,
} from "@/lib/rxnorm-api"
import { VoiceInputButton } from "./voice-input-button"

export interface MedicationDidYouMeanProps {
  /** Current typed or dictated drug term */
  query: string
  /** Called ONLY when the user explicitly taps a suggestion (never silently replaces) */
  onSelectSuggestion: (suggestion: RxNormDrugSuggestion) => void
  /** Called when the user uses "Say it again" or "Spell it out" to update the search term */
  onSpokenTerm?: (spoken: string) => void
  /** Compact inline mode for Notes, Visit Summary, Questions, Medical History, Dr. AI */
  compact?: boolean
}

export function MedicationDidYouMean({
  query,
  onSelectSuggestion,
  onSpokenTerm,
  compact = false,
}: MedicationDidYouMeanProps) {
  const [loading, setLoading] = useState(false)
  const [suggestions, setSuggestions] = useState<RxNormDrugSuggestion[]>([])
  const [retrievedAt, setRetrievedAt] = useState("")
  const [unavailable, setUnavailable] = useState(false)
  const [searchedTerm, setSearchedTerm] = useState("")

  const trimmed = (query || "").trim()

  useEffect(() => {
    if (trimmed.length < 3) {
      setSuggestions([])
      setSearchedTerm("")
      setUnavailable(false)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLoading(true)
      const res = await fetchMedicationSuggestions(trimmed)
      if (cancelled) return
      setSuggestions(res.suggestions)
      setRetrievedAt(res.retrievedAt)
      setUnavailable(Boolean(res.unavailable))
      setSearchedTerm(trimmed)
      setLoading(false)
    }, 380)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [trimmed])

  if (trimmed.length < 3 && !onSpokenTerm) return null

  return (
    <div className={`rounded-xl bg-slate-950/90 border border-indigo-500/25 ${compact ? "p-2.5" : "p-3"} space-y-2 text-xs`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-indigo-300 font-bold text-[11px]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>Did you mean…? (NLM RxNorm drug matcher)</span>
          {loading && <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />}
        </div>

        {onSpokenTerm && (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-[10px] text-gray-300">
              <span>Say it again</span>
              <VoiceInputButton
                fieldLabel="Say medication name again"
                tooltipOverride="Say the medication name again (phonetic/fuzzy match)"
                onTranscript={(txt) => onSpokenTerm(txt)}
              />
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-[10px] text-cyan-200">
              <span>Spell it out</span>
              <VoiceInputButton
                spellMode
                fieldLabel="Spell medication name letter by letter"
                tooltipOverride="Spell the medication letter by letter (e.g. A T O R V A S T A T I N)"
                onTranscript={(word) => onSpokenTerm(word)}
              />
            </span>
          </div>
        )}
      </div>

      {unavailable && (
        <p className="text-[11px] text-amber-300">
          Source unavailable — NLM RxNorm did not respond. You can keep what you typed or try again.
        </p>
      )}

      {!loading && !unavailable && searchedTerm.length >= 3 && suggestions.length === 0 && (
        <p className="text-[11px] text-gray-400">
          No close match found. Try spelling it out or typing part of the name.
        </p>
      )}

      {suggestions.length > 0 && (
        <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-black/50 max-h-48 overflow-y-auto">
          {suggestions.map((s) => (
            <button
              key={s.rxcui}
              type="button"
              onClick={() => onSelectSuggestion(s)}
              className="w-full px-2.5 py-2 text-left hover:bg-indigo-500/15 transition-colors cursor-pointer space-y-0.5"
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                <Pill className="h-3 w-3 text-purple-400 shrink-0" />
                <span className="font-bold text-white">{s.genericName}</span>
                {s.brandNames.length > 0 && (
                  <span className="text-[11px] text-cyan-300">
                    Brand: {s.brandNames.join(", ")}
                  </span>
                )}
              </div>
              {s.strengthForms.length > 0 && (
                <div className="text-[10px] text-gray-400 pl-4 truncate">
                  {s.strengthForms.slice(0, 2).join(" • ")}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-0.5 text-[10px] text-gray-400 pt-1 border-t border-white/5">
        <div className="flex items-center gap-1 text-amber-300/90 font-semibold">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span>Always check the name and dose against your pill bottle or pharmacy label.</span>
        </div>
        <div>
          Source:{" "}
          <a
            href="https://lhncbc.nlm.nih.gov/RxNav/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400 hover:underline"
          >
            NLM RxNorm / RxNav
          </a>
          {retrievedAt ? `, retrieved ${retrievedAt}` : ""} &bull; Only the drug term is sent (no personal identifiers).
        </div>
      </div>
    </div>
  )
}
