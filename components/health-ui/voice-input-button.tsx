"use client"

import React, { useEffect, useState } from "react"
import { AlertCircle, Loader2, Mic, MicOff, ShieldAlert, X } from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "./health-tooltip"
import {
  dismissVoicePrivacyNotice,
  insertTextIntoNativeField,
  isVoicePrivacyNoticeDismissed,
  useDictation,
} from "@/lib/voice-dictation"

export interface VoiceInputButtonProps {
  /** Callback when final dictated text is ready (used for React-controlled inputs). */
  onTranscript?: (text: string) => void
  /** Optional direct DOM input/textarea to insert text into at cursor without overwriting. */
  targetElement?: HTMLInputElement | HTMLTextAreaElement | null
  /** Normalize spoken numbers & units (use ONLY for Vitals, Meds dosage, Lab Results). */
  normalizeNumbersAndUnits?: boolean
  /** Letter-by-letter spell-it-out mode (assembles spoken letters into a single word). */
  spellMode?: boolean
  /** Optional field label for accessible aria-label. */
  fieldLabel?: string
  /** Optional compact size for tight inputs. */
  size?: "sm" | "md"
  className?: string
  tooltipOverride?: string
}

export function VoiceInputButton({
  onTranscript,
  targetElement,
  normalizeNumbersAndUnits = false,
  spellMode = false,
  fieldLabel,
  size = "sm",
  className = "",
  tooltipOverride,
}: VoiceInputButtonProps) {
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(false)
  const [dontShowAgain, setDontShowAgain] = useState(true)

  const { supported, enabled, status, interimText, start, stop, toggle } = useDictation({
    normalizeNumbersAndUnits,
    spellMode,
    onFinalTranscript: (text) => {
      if (!text) return
      if (targetElement && document.contains(targetElement)) {
        insertTextIntoNativeField(targetElement, text)
      }
      onTranscript?.(text)
    },
    onError: (msg) => {
      toast.error(msg)
    },
  })

  // Stop listening automatically if targetElement blurs (unless user clicked the mic itself)
  useEffect(() => {
    if (!targetElement || status !== "listening") return
    const onBlur = () => {
      window.setTimeout(() => {
        if (document.activeElement !== targetElement) {
          stop()
        }
      }, 150)
    }
    targetElement.addEventListener("blur", onBlur)
    return () => targetElement.removeEventListener("blur", onBlur)
  }, [targetElement, status, stop])

  // If user turned off Voice Input in Settings, hide mic completely
  if (!enabled) return null

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!supported) return
    if (status === "listening") {
      toggle()
      return
    }
    if (!isVoicePrivacyNoticeDismissed()) {
      setShowPrivacyNotice(true)
      return
    }
    toggle()
  }

  const isListening = status === "listening"
  const isProcessing = status === "processing"
  const isError = status === "error"

  const tooltipText = !supported
    ? "Voice input isn't supported in this browser. Try Chrome, Edge, or Safari."
    : tooltipOverride ||
      (isListening
        ? "Listening… Tap again to stop."
        : spellMode
          ? "Spell it out letter by letter. Tap again to stop."
          : "Tap to speak. Tap again to stop.")

  const ariaLabel = fieldLabel
    ? `${isListening ? "Stop voice input" : "Voice input"} for ${fieldLabel}`
    : isListening
      ? "Stop voice input"
      : "Tap to speak"

  const btnSize = size === "md" ? "h-8 w-8" : "h-6 w-6"
  const iconSize = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"

  return (
    <>
      <span data-voice-button="true" className={`relative inline-flex items-center ${className}`}>
        <HealthTooltip content={tooltipText} ariaLabel={ariaLabel}>
          <button
            type="button"
            disabled={!supported}
            onClick={handleClick}
            aria-label={ariaLabel}
            aria-pressed={isListening}
            className={`${btnSize} rounded-lg inline-flex items-center justify-center transition-all shrink-0 ${
              !supported
                ? "text-gray-600 bg-white/[0.02] cursor-not-allowed opacity-50"
                : isListening
                  ? "bg-rose-600 text-white shadow-md shadow-rose-600/40 animate-pulse cursor-pointer"
                  : isError
                    ? "bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                    : "text-gray-400 hover:text-cyan-300 hover:bg-white/10 cursor-pointer"
            }`}
          >
            {!supported ? (
              <MicOff className={iconSize} />
            ) : isProcessing ? (
              <Loader2 className={`${iconSize} animate-spin`} />
            ) : isError ? (
              <AlertCircle className={iconSize} />
            ) : (
              <Mic className={iconSize} />
            )}
          </button>
        </HealthTooltip>

        {/* Live interim transcript pill while speaking */}
        {isListening && (
          <span
            role="status"
            aria-live="polite"
            className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[100120] max-w-[90vw] px-3.5 py-2 rounded-2xl bg-slate-950/95 border border-rose-500/40 shadow-2xl text-xs text-white flex items-center gap-2 backdrop-blur-md"
          >
            <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping shrink-0" />
            <span className="truncate max-w-[70vw]">
              {interimText || (spellMode ? "Listening for letters (e.g. A T O R V A S T A T I N)…" : "Listening… speak now")}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                stop()
              }}
              className="ml-1 px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-[10px] font-bold text-white cursor-pointer shrink-0"
            >
              Stop
            </button>
          </span>
        )}
      </span>

      {/* One-time Voice Input Privacy Notice */}
      {showPrivacyNotice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100150] bg-black/75 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setShowPrivacyNotice(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-slate-950 border border-white/15 p-5 space-y-3.5 text-xs text-gray-200 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0" />
                <h3 className="text-sm font-black text-white">Voice Input Privacy Notice</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyNotice(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
                aria-label="Close notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="leading-relaxed text-gray-300">
              Voice input uses your browser&apos;s speech service. In Chrome/Edge, audio may be processed by Google/Microsoft. Avoid dictating sensitive details if you&apos;re not comfortable with that.
            </p>
            <p className="text-[11px] text-gray-400">
              Secure Life Hub never records, stores, or uploads your audio — only the final transcribed text goes into the field. You can turn voice input off anytime in Settings.
            </p>
            <label className="flex items-center gap-2 text-gray-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="rounded accent-cyan-500"
              />
              <span>Don&apos;t show again</span>
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowPrivacyNotice(false)}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (dontShowAgain) dismissVoicePrivacyNotice()
                  setShowPrivacyNotice(false)
                  start()
                }}
                className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer"
              >
                Continue &amp; Speak
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
