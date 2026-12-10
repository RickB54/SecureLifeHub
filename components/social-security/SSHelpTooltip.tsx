"use client"

import React, { useState, useRef, useEffect } from "react"
import { HelpCircle, X, BookOpen } from "lucide-react"

interface SSHelpTooltipProps {
  title: string
  content: string
  example?: string
  helpTopicId?: string
  onOpenHelpTopic?: (topicId: string) => void
  size?: "sm" | "md"
}

/**
 * Tap-friendly "?" help popover that works on phone taps AND desktop clicks (never hover-only).
 * Optionally links straight to the matching topic in the Help modal / Help Center.
 */
export function SSHelpTooltip({
  title,
  content,
  example,
  helpTopicId,
  onOpenHelpTopic,
  size = "sm",
}: SSHelpTooltipProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        aria-label={`Help: ${title}`}
        title={`Tap for help: ${title}`}
        className={`inline-flex items-center justify-center rounded-full text-blue-400 hover:text-blue-300 hover:bg-blue-500/15 transition-colors cursor-pointer ${
          size === "md" ? "h-6 w-6" : "h-5 w-5"
        }`}
      >
        <HelpCircle className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-auto bottom-4 sm:bottom-auto sm:top-full sm:mt-1.5 z-50 sm:w-80 p-3.5 rounded-2xl bg-slate-900 border border-blue-500/40 shadow-2xl text-left space-y-2 text-xs text-slate-200"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-black text-blue-200 leading-snug">{title}</div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close help"
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">{content}</p>
          {example && (
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-[11px] text-blue-200">
              <strong>Example:</strong> {example}
            </div>
          )}
          {helpTopicId && onOpenHelpTopic && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onOpenHelpTopic(helpTopicId)
              }}
              className="w-full py-1.5 px-2.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/35 border border-blue-500/35 text-blue-200 font-bold text-[11px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="h-3 w-3" /> Open full Help topic
            </button>
          )}
        </div>
      )}
    </div>
  )
}
