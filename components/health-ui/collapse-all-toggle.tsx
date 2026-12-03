"use client"

import React from "react"
import { ChevronsDownUp, ChevronsUpDown } from "lucide-react"
import { HealthTooltip } from "./health-tooltip"

export interface CollapseAllToggleProps {
  allExpanded: boolean
  onToggle: () => void
  className?: string
  showLabel?: boolean
}

/**
 * Shared Collapse all / Expand all icon toggle for Health Hub pages with 2+ collapsible sections.
 */
export function CollapseAllToggle({
  allExpanded,
  onToggle,
  className = "",
  showLabel = true,
}: CollapseAllToggleProps) {
  return (
    <HealthTooltip content="Collapse or expand all sections on this page">
      <button
        type="button"
        onClick={onToggle}
        aria-label={allExpanded ? "Collapse all sections" : "Expand all sections"}
        aria-pressed={!allExpanded}
        className={`h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${className}`}
      >
        {allExpanded ? (
          <ChevronsDownUp className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0" />
        )}
        {showLabel && (
          <span className="hidden sm:inline">{allExpanded ? "Collapse all" : "Expand all"}</span>
        )}
      </button>
    </HealthTooltip>
  )
}
