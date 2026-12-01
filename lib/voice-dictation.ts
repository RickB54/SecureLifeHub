"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { assembleSpelledWord } from "./rxnorm-api"

export const VOICE_ENABLED_KEY = "slh_voice_input_enabled_v1"
export const VOICE_LANG_KEY = "slh_voice_input_lang_v1"
export const VOICE_PRIVACY_DISMISSED_KEY = "slh_voice_privacy_dismissed_v1"

export const VOICE_LANGUAGE_OPTIONS = [
  { value: "auto", label: "Browser default" },
  { value: "en-US", label: "English (US)" },
  { value: "en-GB", label: "English (UK)" },
  { value: "en-CA", label: "English (Canada)" },
  { value: "es-US", label: "Spanish (US)" },
  { value: "fr-CA", label: "French (Canada)" },
]

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
}

export function getVoiceInputEnabled(): boolean {
  if (typeof window === "undefined") return true
  try {
    const raw = localStorage.getItem(VOICE_ENABLED_KEY)
    return raw === null ? true : raw === "true"
  } catch {
    return true
  }
}

export function setVoiceInputEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(VOICE_ENABLED_KEY, String(enabled))
    window.dispatchEvent(new CustomEvent("slh-voice-settings-changed", { detail: { enabled } }))
  } catch {
    // ignore
  }
}

export function getVoiceInputLanguage(): string {
  if (typeof window === "undefined") return "en-US"
  try {
    const saved = localStorage.getItem(VOICE_LANG_KEY)
    if (saved && saved !== "auto") return saved
  } catch {
    // ignore
  }
  return (typeof navigator !== "undefined" && navigator.language) || "en-US"
}

export function getVoiceInputLanguagePref(): string {
  if (typeof window === "undefined") return "auto"
  try {
    return localStorage.getItem(VOICE_LANG_KEY) || "auto"
  } catch {
    return "auto"
  }
}

export function setVoiceInputLanguagePref(lang: string): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(VOICE_LANG_KEY, lang || "auto")
    window.dispatchEvent(new CustomEvent("slh-voice-settings-changed", { detail: { lang } }))
  } catch {
    // ignore
  }
}

export function isVoicePrivacyNoticeDismissed(): boolean {
  if (typeof window === "undefined") return false
  try {
    return localStorage.getItem(VOICE_PRIVACY_DISMISSED_KEY) === "true"
  } catch {
    return false
  }
}

export function dismissVoicePrivacyNotice(): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(VOICE_PRIVACY_DISMISSED_KEY, "true")
  } catch {
    // ignore
  }
}

// ============================================================================
// SINGLETON MANAGER — strictly ONE field may listen at a time
// ============================================================================
let activeStopFn: (() => void) | null = null

export function stopAnyActiveDictation(): void {
  if (activeStopFn) {
    const fn = activeStopFn
    activeStopFn = null
    try {
      fn()
    } catch {
      // ignore
    }
  }
}

// ============================================================================
// DETERMINISTIC TRANSCRIPT PROCESSING (NO AI REWRITING!)
// ============================================================================

const WORD_NUMS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
}

function parseSpokenNumberPhrase(phrase: string): string | null {
  const words = phrase.toLowerCase().trim().split(/[\s-]+/).filter(Boolean)
  if (words.length === 0) return null
  if (/^\d+(\.\d+)?$/.test(phrase.trim())) return phrase.trim()

  // Handle "ninety eight point six"
  const ptIdx = words.indexOf("point")
  if (ptIdx > 0 && ptIdx < words.length - 1) {
    const left = parseSpokenNumberPhrase(words.slice(0, ptIdx).join(" "))
    const right = words
      .slice(ptIdx + 1)
      .map((w) => (w in WORD_NUMS ? String(WORD_NUMS[w]) : w))
      .join("")
    if (left && /^\d+$/.test(right)) return `${left}.${right}`
  }

  // Handle "one twenty" -> 120, "one forty five" -> 145
  if (words.length >= 2 && words[0] === "one" && words[1] in WORD_NUMS && WORD_NUMS[words[1]] >= 10) {
    let val = 100 + WORD_NUMS[words[1]]
    if (words[2] && words[2] in WORD_NUMS && WORD_NUMS[words[2]] < 10) val += WORD_NUMS[words[2]]
    if (words.length <= 3) return String(val)
  }

  let total = 0
  let current = 0
  let matchedAny = false
  for (const w of words) {
    if (w === "and") continue
    if (w in WORD_NUMS) {
      current += WORD_NUMS[w]
      matchedAny = true
    } else if (w === "hundred") {
      current = (current || 1) * 100
      matchedAny = true
    } else if (w === "thousand") {
      total += (current || 1) * 1000
      current = 0
      matchedAny = true
    } else {
      return null
    }
  }
  return matchedAny ? String(total + current) : null
}

/**
 * Normalizes spoken numbers & clinical units ONLY for numeric/clinical fields (Vitals, Meds dosage, Lab Results).
 * Examples:
 *  - "one twenty over eighty" -> "120/80"
 *  - "five hundred milligrams" -> "500 mg"
 *  - "ninety eight point six" -> "98.6"
 */
export function normalizeSpokenNumbersAndUnits(input: string): string {
  let out = input

  // Blood pressure pattern: "<num> over <num>"
  out = out.replace(
    /\b([a-z0-9\s-]{1,25}?)\s+over\s+([a-z0-9\s-]{1,20})\b/gi,
    (full, a, b) => {
      const na = parseSpokenNumberPhrase(a)
      const nb = parseSpokenNumberPhrase(b)
      return na && nb ? `${na}/${nb}` : full
    }
  )

  // "<spoken number> <unit>"
  out = out.replace(
    /\b((?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|point|and|\d+(?:\.\d+)?)[\s-]*)+)\s+(milligrams?|mg|micrograms?|mcg|grams?|g|milliliters?|ml|liters?|units?|iu|pounds?|lbs?|kilograms?|kg|percent|mmhg|bpm)\b/gi,
    (full, numPhrase, unitRaw) => {
      const n = parseSpokenNumberPhrase(numPhrase)
      if (!n) return full
      const u = unitRaw.toLowerCase()
      const normUnit =
        u.startsWith("milligram") || u === "mg" ? "mg" :
        u.startsWith("microgram") || u === "mcg" ? "mcg" :
        u.startsWith("gram") || u === "g" ? "g" :
        u.startsWith("milliliter") || u === "ml" ? "mL" :
        u.startsWith("liter") ? "L" :
        u.startsWith("pound") || u.startsWith("lb") ? "lb" :
        u.startsWith("kilogram") || u === "kg" ? "kg" :
        u === "percent" ? "%" :
        u === "mmhg" ? "mmHg" :
        u === "bpm" ? "bpm" :
        u === "iu" ? "IU" :
        u.startsWith("unit") ? "units" : unitRaw
      return `${n} ${normUnit}`
    }
  )

  // Standalone spoken decimal or number (e.g. "ninety eight point six")
  const whole = parseSpokenNumberPhrase(out)
  if (whole) return whole

  return out
}

export function processDictationTranscript(
  raw: string,
  opts?: { normalizeNumbersAndUnits?: boolean; spellMode?: boolean; capitalizeFirst?: boolean }
): string {
  if (!raw) return ""
  if (opts?.spellMode) {
    return assembleSpelledWord(raw)
  }

  let text = raw.trim()

  // Voice commands: punctuation & newlines
  text = text
    .replace(/\bnew paragraph\b/gi, "\n\n")
    .replace(/\bnew line\b/gi, "\n")
    .replace(/\s*\bquestion mark\b/gi, "?")
    .replace(/\s*\bexclamation mark\b/gi, "!")
    .replace(/\s*\bperiod\b/gi, ".")
    .replace(/\s*\bcomma\b/gi, ",")
    .replace(/\s+([.,?!])/g, "$1")
    .replace(/([.,?!])([A-Za-z])/g, "$1 $2")
    .replace(/[ \t]{2,}/g, " ")

  if (opts?.normalizeNumbersAndUnits) {
    text = normalizeSpokenNumbersAndUnits(text)
  }

  // Auto-capitalize start of sentences
  text = text.replace(/(^|[.!?]\s+|\n+)([a-z])/g, (_, prefix, ch) => `${prefix}${ch.toUpperCase()}`)
  if (opts?.capitalizeFirst !== false && /^[a-z]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1)
  }

  return text
}

/**
 * Inserts dictated text at cursor (or appends) on a native HTMLInputElement / HTMLTextAreaElement
 * and dispatches React-compatible input & change events without overwriting existing text.
 */
export function insertTextIntoNativeField(
  el: HTMLInputElement | HTMLTextAreaElement,
  textToInsert: string
): string {
  const current = el.value || ""
  const start = typeof el.selectionStart === "number" ? el.selectionStart : current.length
  const end = typeof el.selectionEnd === "number" ? el.selectionEnd : current.length

  const before = current.slice(0, start)
  const after = current.slice(end)
  const needsLeadingSpace =
    before.length > 0 &&
    !/[\s\n]$/.test(before) &&
    !/^[.,?!\n]/.test(textToInsert)
  const needsTrailingSpace =
    after.length > 0 &&
    !/^[\s.,?!\n]/.test(after) &&
    !/[\s\n]$/.test(textToInsert)

  const inserted = `${needsLeadingSpace ? " " : ""}${textToInsert}${needsTrailingSpace ? " " : ""}`
  const nextVal = `${before}${inserted}${after}`

  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set
  if (nativeSetter) {
    nativeSetter.call(el, nextVal)
  } else {
    el.value = nextVal
  }

  el.dispatchEvent(new Event("input", { bubbles: true }))
  el.dispatchEvent(new Event("change", { bubbles: true }))

  try {
    const caret = before.length + inserted.length
    el.setSelectionRange(caret, caret)
  } catch {
    // ignore for input types without selectionRange
  }
  return nextVal
}

export type DictationStatus = "idle" | "listening" | "processing" | "error"

export function mapSpeechErrorFriendly(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Click the lock/site-settings icon in your browser's address bar, allow Microphone access, and try again."
    case "no-speech":
      return "No speech detected. Check your microphone and try speaking again."
    case "audio-capture":
      return "No microphone was found. Connect a microphone and try again."
    case "network":
      return "Voice recognition network error. Check your internet connection and try again."
    case "aborted":
      return ""
    default:
      return "Voice input stopped unexpectedly. Please try again."
  }
}

export interface UseDictationOptions {
  normalizeNumbersAndUnits?: boolean
  spellMode?: boolean
  onFinalTranscript: (text: string) => void
  onError?: (friendlyMessage: string) => void
}

export function useDictation(opts: UseDictationOptions) {
  const [supported, setSupported] = useState<boolean>(true)
  const [enabled, setEnabled] = useState<boolean>(true)
  const [status, setStatus] = useState<DictationStatus>("idle")
  const [interimText, setInterimText] = useState<string>("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const recognitionRef = useRef<any>(null)
  const optsRef = useRef(opts)
  optsRef.current = opts

  useEffect(() => {
    setSupported(isSpeechRecognitionSupported())
    setEnabled(getVoiceInputEnabled())
    const sync = () => setEnabled(getVoiceInputEnabled())
    window.addEventListener("slh-voice-settings-changed", sync)
    window.addEventListener("storage", sync)
    return () => {
      window.removeEventListener("slh-voice-settings-changed", sync)
      window.removeEventListener("storage", sync)
    }
  }, [])

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // ignore
      }
      recognitionRef.current = null
    }
    setStatus("idle")
    setInterimText("")
  }, [])

  // Stop automatically on unmount, page navigation, or app backgrounding
  useEffect(() => {
    const onVisChange = () => {
      if (document.hidden && recognitionRef.current) stop()
    }
    const onPageHide = () => {
      if (recognitionRef.current) stop()
    }
    document.addEventListener("visibilitychange", onVisChange)
    window.addEventListener("pagehide", onPageHide)
    return () => {
      document.removeEventListener("visibilitychange", onVisChange)
      window.removeEventListener("pagehide", onPageHide)
      stop()
    }
  }, [stop])

  const start = useCallback(() => {
    if (!isSpeechRecognitionSupported()) return
    if (!getVoiceInputEnabled()) return

    // Enforce strictly one field listening at a time
    stopAnyActiveDictation()

    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognitionCtor) return

    setErrorMsg(null)
    setInterimText("")
    setStatus("listening")

    const recognition = new SpeechRecognitionCtor()
    recognition.lang = getVoiceInputLanguage()
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1

    recognitionRef.current = recognition
    activeStopFn = stop

    let finalBuffer = ""

    recognition.onresult = (event: any) => {
      let interim = ""
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const transcript = String(res?.[0]?.transcript || "")
        if (res.isFinal) {
          finalBuffer += (finalBuffer ? " " : "") + transcript
        } else {
          interim += transcript
        }
      }
      setInterimText(interim.trim())
    }

    recognition.onerror = (event: any) => {
      const msg = mapSpeechErrorFriendly(String(event?.error || ""))
      if (msg) {
        setErrorMsg(msg)
        setStatus("error")
        optsRef.current.onError?.(msg)
      } else {
        setStatus("idle")
      }
      setInterimText("")
      recognitionRef.current = null
      if (activeStopFn === stop) activeStopFn = null
    }

    recognition.onend = () => {
      const committed = finalBuffer.trim()
      recognitionRef.current = null
      if (activeStopFn === stop) activeStopFn = null
      setInterimText("")
      if (committed) {
        setStatus("processing")
        const processed = processDictationTranscript(committed, {
          normalizeNumbersAndUnits: optsRef.current.normalizeNumbersAndUnits,
          spellMode: optsRef.current.spellMode,
        })
        optsRef.current.onFinalTranscript(processed)
      }
      setStatus((prev) => (prev === "error" ? "error" : "idle"))
    }

    try {
      recognition.start()
    } catch {
      setStatus("error")
      const msg = "Could not start microphone. Please try again."
      setErrorMsg(msg)
      optsRef.current.onError?.(msg)
    }
  }, [stop])

  const toggle = useCallback(() => {
    if (status === "listening") stop()
    else start()
  }, [status, start, stop])

  return {
    supported,
    enabled,
    status,
    interimText,
    errorMsg,
    start,
    stop,
    toggle,
  }
}
