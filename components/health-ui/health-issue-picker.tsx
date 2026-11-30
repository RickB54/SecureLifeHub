"use client"

import React, { useEffect, useMemo, useState } from "react"
import { Activity, X } from "lucide-react"
import { SmartSelect } from "./smart-select"
import {
  fetchAllIssueLinks,
  fetchHealthIssues,
  getCachedAllIssueLinks,
  getCachedHealthIssues,
  subscribeHealthIssues,
  type HealthIssue,
  type HealthIssueLink,
  type HealthIssueLinkItemType,
} from "@/lib/health-issues-api"
import { HEALTH_LABELS } from "@/lib/health-labels"

/**
 * Shared hook to read cached Health Issues & Links (loads once per session, zero polling).
 */
export function useHealthIssuesCache(userId?: string | null) {
  const [issues, setIssues] = useState<HealthIssue[]>(() => getCachedHealthIssues(userId) || [])
  const [links, setLinks] = useState<HealthIssueLink[]>(() => getCachedAllIssueLinks(userId) || [])

  useEffect(() => {
    if (!userId) return
    let mounted = true
    Promise.all([fetchHealthIssues(userId), fetchAllIssueLinks(userId)]).then(([iss, lnk]) => {
      if (!mounted) return
      setIssues(iss)
      setLinks(lnk)
    })
    const unsub = subscribeHealthIssues(() => {
      setIssues(getCachedHealthIssues(userId) || [])
      setLinks(getCachedAllIssueLinks(userId) || [])
    })
    return () => {
      mounted = false
      unsub()
    }
  }, [userId])

  return { issues, links }
}

/**
 * Multi-select SmartSelect for linking any Health record to one or more Health Issues.
 */
export function HealthIssueMultiSelect({
  userId,
  selectedIssueIds,
  onChange,
  label = `Related ${HEALTH_LABELS.HEALTH_ISSUES.toLowerCase()}`,
  compact = false,
}: {
  userId?: string | null
  selectedIssueIds: string[]
  onChange: (ids: string[]) => void
  label?: string
  compact?: boolean
}) {
  const { issues } = useHealthIssuesCache(userId)

  const options = useMemo(
    () =>
      issues
        .filter((i) => !selectedIssueIds.includes(i.id))
        .map((i) => ({ value: i.id, label: `${i.title} (${i.status})` })),
    [issues, selectedIssueIds]
  )

  const selectedIssues = useMemo(
    () =>
      selectedIssueIds
        .map((id) => issues.find((i) => i.id === id))
        .filter((i): i is HealthIssue => Boolean(i)),
    [selectedIssueIds, issues]
  )

  if (issues.length === 0) return null

  return (
    <div className="space-y-1.5">
      <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">{label}</label>
      {selectedIssues.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedIssues.map((iss) => (
            <span
              key={iss.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-200 text-[11px] font-semibold"
            >
              <Activity className="h-3 w-3 text-rose-400" />
              <span className="truncate max-w-[180px]">{iss.title}</span>
              <button
                type="button"
                onClick={() => onChange(selectedIssueIds.filter((id) => id !== iss.id))}
                className="text-rose-300 hover:text-white cursor-pointer"
                aria-label={`Unlink ${iss.title}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {options.length > 0 && (
        <SmartSelect
          fieldKey="health_related_issue_picker"
          value=""
          onChange={(val) => {
            if (val && issues.some((i) => i.id === val) && !selectedIssueIds.includes(val)) {
              onChange([...selectedIssueIds, val])
            }
          }}
          defaults={options}
          placeholder={`Link to a ${HEALTH_LABELS.HEALTH_ISSUES.toLowerCase().replace(/s$/, "")}...`}
          compact={compact}
        />
      )}
    </div>
  )
}

/**
 * Small clickable issue chip(s) displayed on Appointments, Visit Summaries, Referrals,
 * Letters, Notes, Questions, Lab Reports, and Medications. Clicking opens the issue.
 */
export function HealthIssueChips({
  userId,
  itemType,
  itemId,
  onOpenIssue,
}: {
  userId?: string | null
  itemType: HealthIssueLinkItemType
  itemId?: string | null
  onOpenIssue?: (issueId: string) => void
}) {
  const { issues, links } = useHealthIssuesCache(userId)

  const linkedIssues = useMemo(() => {
    if (!itemId) return []
    const ids = new Set(links.filter((l) => l.item_type === itemType && l.item_id === itemId).map((l) => l.issue_id))
    return issues.filter((i) => ids.has(i.id))
  }, [issues, links, itemType, itemId])

  if (linkedIssues.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {linkedIssues.map((iss) => (
        <button
          key={iss.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            if (onOpenIssue) {
              onOpenIssue(iss.id)
            } else if (typeof window !== "undefined") {
              window.location.href = `/?page=type-health-records&tab=issues&issue=${encodeURIComponent(iss.id)}`
            }
          }}
          title={`Open ${HEALTH_LABELS.HEALTH_ISSUES}: ${iss.title}`}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-[10px] font-bold cursor-pointer"
        >
          <Activity className="h-2.5 w-2.5 text-rose-400" />
          <span className="truncate max-w-[140px]">{iss.title}</span>
        </button>
      ))}
    </div>
  )
}
