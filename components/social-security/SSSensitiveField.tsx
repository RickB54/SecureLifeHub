"use client"

import React, { useState, useEffect, useRef } from "react"
import { Copy, Eye, EyeOff, Check } from "lucide-react"
import { toast } from "sonner"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

export function maskSensitiveValue(value?: string | null, kind: "ssn" | "mbi" | "ref" = "ref"): string {
  const clean = String(value || "").trim()
  if (!clean) return "—"
  const last4 = clean.slice(-4)
  if (kind === "ssn") return `•••-••-${last4}`
  if (kind === "mbi") return `••••-•••-${last4}`
  if (clean.length <= 4) return `••••${last4}`
  return `•••• ${last4}`
}

/**
 * Masked-by-default sensitive value display:
 * - Full value is NEVER in the DOM until Reveal is clicked.
 * - Auto-hides 15 seconds after Reveal.
 * - Copy clears clipboard after 30 seconds.
 */
export function SSSensitiveDisplay({
  value,
  kind = "ref",
  label,
  className = "",
}: {
  value?: string | null
  kind?: "ssn" | "mbi" | "ref"
  label?: string
  className?: string
}) {
  const clean = String(value || "").trim()
  const [revealed, setRevealed] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [copied, setCopied] = useState(false)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
      if (tickRef.current) clearInterval(tickRef.current)
    }
  }, [])

  if (!clean) return <span className={`text-slate-500 ${className}`}>—</span>

  const handleToggleReveal = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (revealed) {
      setRevealed(false)
      setSecondsLeft(0)
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
      if (tickRef.current) clearInterval(tickRef.current)
      return
    }
    setRevealed(true)
    setSecondsLeft(15)
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    if (tickRef.current) clearInterval(tickRef.current)
    tickRef.current = setInterval(() => {
      setSecondsLeft((s) => (s > 1 ? s - 1 : 0))
    }, 1000)
    hideTimerRef.current = setTimeout(() => {
      setRevealed(false)
      setSecondsLeft(0)
      if (tickRef.current) clearInterval(tickRef.current)
    }, 15000)
  }

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(clean)
      setCopied(true)
      toast.success(`${label || "Value"} copied — clipboard clears in 30s`)
      setTimeout(() => setCopied(false), 2000)
      setTimeout(() => {
        navigator.clipboard.writeText("").catch(() => {})
      }, 30000)
    } catch {
      toast.error("Could not copy to clipboard")
    }
  }

  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${className}`}>
      <span className={revealed ? "text-amber-200 font-bold" : "text-slate-300"}>
        {revealed ? clean : maskSensitiveValue(clean, kind)}
      </span>
      {revealed && secondsLeft > 0 && (
        <span className="text-[9px] text-amber-400">({secondsLeft}s)</span>
      )}
      <HealthTooltip content={revealed ? "Hide value" : "Reveal full value (auto-hides in 15s)"}>
        <button
          type="button"
          onClick={handleToggleReveal}
          aria-label={revealed ? "Hide sensitive value" : "Reveal sensitive value"}
          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
        >
          {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
        </button>
      </HealthTooltip>
      <HealthTooltip content="Copy value (clipboard clears after 30s)">
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy sensitive value"
          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
        </button>
      </HealthTooltip>
    </span>
  )
}

/**
 * Masked-by-default sensitive form input with 15s auto-hide Reveal & 30s auto-clear Copy.
 */
export function SSSensitiveInput({
  value,
  onChange,
  placeholder,
  maxLength,
  label,
  className = "",
}: {
  value: string
  onChange: (next: string) => void
  placeholder?: string
  maxLength?: number
  label?: string
  className?: string
}) {
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    }
  }, [])

  const toggleReveal = () => {
    if (revealed) {
      setRevealed(false)
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
      return
    }
    setRevealed(true)
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => setRevealed(false), 15000)
  }

  const handleCopy = async () => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast.success(`${label || "Value"} copied — clipboard clears in 30s`)
      setTimeout(() => setCopied(false), 2000)
      setTimeout(() => {
        navigator.clipboard.writeText("").catch(() => {})
      }, 30000)
    } catch {
      toast.error("Could not copy to clipboard")
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        type={revealed ? "text" : "password"}
        maxLength={maxLength}
        data-no-voice="true"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`flex-1 h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white ${className}`}
      />
      <HealthTooltip content={revealed ? "Hide value" : "Reveal (auto-hides in 15s)"}>
        <button
          type="button"
          onClick={toggleReveal}
          aria-label={revealed ? "Hide value" : "Reveal value"}
          className="h-9 w-9 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 shrink-0 cursor-pointer"
        >
          {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </HealthTooltip>
      {value && (
        <HealthTooltip content="Copy (clears clipboard after 30s)">
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy value"
            className="h-9 w-9 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 shrink-0 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </HealthTooltip>
      )}
    </div>
  )
}
