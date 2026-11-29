"use client"

import React from "react"
import { useRouter } from "next/navigation"
import { Calendar as CalendarIcon } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import type { CalendarSectionKey } from "@/lib/calendar-section-config"

interface CalendarShortcutProps {
  section: CalendarSectionKey
  fromLabel?: string
  className?: string
  compact?: boolean
}

/**
 * Zero-egress Calendar shortcut button.
 * - Shows icon + "Calendar" on desktop, icon-only on phones.
 * - Tooltip: "Open Calendar".
 * - Uses router.push('/calendar?section=<section>') so browser Back returns cleanly.
 */
export function CalendarShortcut({
  section,
  fromLabel,
  className = "",
  compact = false,
}: CalendarShortcutProps) {
  const router = useRouter()

  const handleClick = () => {
    const qs = new URLSearchParams({ section })
    if (fromLabel) qs.set("from", fromLabel)
    router.push(`/calendar?${qs.toString()}`)
  }

  return (
    <HealthTooltip content="Open Calendar">
      <button
        type="button"
        onClick={handleClick}
        aria-label="Open Calendar"
        title="Open Calendar"
        className={`inline-flex items-center justify-center gap-1.5 ${
          compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-xs"
        } rounded-xl bg-blue-600/15 hover:bg-blue-600/25 text-blue-300 hover:text-white border border-blue-500/30 font-bold transition-all cursor-pointer shrink-0 ${className}`}
      >
        <CalendarIcon className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">Calendar</span>
      </button>
    </HealthTooltip>
  )
}
