// @ts-nocheck
"use client"

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createPortal } from "react-dom"
import {
  X,
  Plus,
  Trash2,
  Printer,
  Download,
  Upload,
  Check,
  Edit2,
  Pencil,
  FileSpreadsheet,
  Maximize2,
  BarChart3,
  Zap,
  RotateCcw,
  History,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  CreditCard,
  Play,
  CheckCircle,
  Calendar,
  StickyNote,
  AppWindow,
  Copy,
  ExternalLink,
  Bot,
  Lock,
  Unlock,
  Search,
  Activity,
  Filter,
  ArrowUpDown,
  RefreshCw,
  MoreHorizontal,
} from "lucide-react"
import { toast as sonnerToast } from "sonner"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { buildAllSlhAppsForJournal } from "@/lib/slh-app-map"
import {
  AG_ACCOUNT_NOTE_MAX_LEN,
  applyBulkAgentPlanToRows,
  clampAccountNote,
  clampStatusNote,
  cloudRecordsToTrackerData,
  computeBrowserMergePlan,
  getEnvironmentBadgeInfo,
  getRowAgentNames,
  trackerDataToCloudRecords,
  type AgCloudAccountRow,
  type AgConflictItem,
  type AgMergeCandidate,
  type BulkAgentPlan,
} from "@/lib/ag-tracker-sync"
import {
  fetchAgTrackerCloud,
  flushOfflineQueue,
  getMergeBackupStatus,
  loadOfflineQueue,
  removeMergeBackupCopy,
  saveMergeBackupCopy,
  syncAgTrackerChangesToCloud,
} from "@/lib/ag-tracker-api"
import {
  AgBulkAgentsBar,
  AgStatusNoteEditor,
  AgSyncStatusBar,
  AgTrackerConflictModal,
  AgTrackerMergeModal,
} from "./AgTrackerSyncPanels"
import { formatDate } from "./journal/dates"
import AgAccountTrackerReports from "./AgAccountTrackerReports"
import AgAccountTrackerHelpModal from "./AgAccountTrackerHelpModal"
import PaidServicesModal from "./PaidServicesModal"
import TrackerErrorBoundary from "./TrackerErrorBoundary"
import { getActiveLocalItem, setActiveLocalItem, getActiveStorageUserId, setActiveStorageUserId } from "@/lib/user-storage"
import { useAuth } from "@/components/auth-provider"
import { supabase } from "@/lib/supabase"

// Neutral default row labels for brand-new accounts (existing user data is preserved in user-scoped storage)
export const DEFAULT_ROW_LABELS = [
  "Account 1",
  "Account 2",
  "Account 3",
]

const STORAGE_KEY = "slh-ag-account-tracker-v1"
const SAVED_ROSTER_KEY = "slh-ag-tracker-saved-roster-v1"
const HISTORY_STORAGE_KEY = "slh-ag-tracker-history"
const CARRYOVER_STORAGE_KEY = "slh-ag-tracker-carryover"
export const AGENTS_STORAGE_KEY = "slh-ag-tracker-agents"
const SAVED_DEFAULT_AGENTS_KEY = "slh-ag-tracker-default-agents-v1"
const NOTES_MIGRATED_KEY = "slh-ag-tracker-notes-migrated"
const OUT_MIGRATED_KEY = "slh-ag-tracker-out-migrated-v1"
const NOTES_EXPANDED_KEY = "slh-ag-tracker-notes-expanded"
const EXPANDED_ROWS_KEY = "slh-ag-tracker-expanded-rows"
const DAY_FILTER_KEY = "slh-ag-tracker-dayfilter"
const SORT_MODE_KEY = "slh-ag-tracker-sort"
const ACTIVE_TAB_KEY = "slh-ag-tracker-activetab"

const DEFAULT_AGENTS = ["Gemini", "Claude"]

export type LineStatus = "In use" | "Low" | "Out" | "Done" | "Verify Error" | (string & {}) | ""

export interface TrackerRowLine {
  id: string
  googleAccount: string
  usedOn: string
  nextAvailable: string
  status?: LineStatus
  notes: string
  isCustomGoogleAccount?: boolean
  agent: string
}

export interface TrackerRow {
  id: string
  label: string
  lines: TrackerRowLine[]
  note?: string
  noteUpdatedAt?: string
  statusReason?: string
  statusNote?: string
  statusNoteUpdatedAt?: string
  statusChangedWithoutNote?: boolean
  locked?: boolean
  disabled?: boolean
  updatedAt?: string
}

export interface AccountTracker {
  id: string
  title: string
  appName: string
  appTags?: string[]
  rows: TrackerRow[]
  trackerNotes: string
  day?: string
}

export interface TrackerOptions {
  customGoogleAccounts: string[]
  accountResetHours?: Record<string, number>
  customAppNames?: string[]
}

export interface AgTrackerStorageData {
  trackers: AccountTracker[]
  activeTrackerIndex: number
  options: TrackerOptions
}

// Convert Date to local ISO string (YYYY-MM-DDTHH:mm)
export function toLocalIsoString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// Format local ISO string to MM-DD-YYYY h:mm AM/PM (nowrap, full date visible)
export function formatDisplayDateTime(isoStr: string): string {
  if (!isoStr) return ""
  const parts = isoStr.split("T")
  const dateParts = parts[0]?.split("-")
  if (!dateParts || dateParts.length !== 3) return isoStr

  const year = dateParts[0]
  const month = dateParts[1]
  const day = dateParts[2]

  if (parts.length < 2 || !parts[1]) {
    return `${month}-${day}-${year}`
  }

  const timeParts = parts[1].split(":")
  let hours = parseInt(timeParts[0] || "0", 10)
  const minutes = timeParts[1] || "00"
  const ampm = hours >= 12 ? "PM" : "AM"
  hours = hours % 12 || 12

  return `${month}-${day}-${year} ${hours}:${minutes} ${ampm}`
}

// Format date-time without year: MM-DD h:mm AM/PM
export function formatDisplayDateTimeNoYear(isoStr: string): string {
  if (!isoStr) return ""
  const parts = isoStr.split("T")
  const datePart = parts[0]
  const dateParts = datePart?.split("-")
  if (!dateParts || dateParts.length !== 3) return isoStr
  const month = dateParts[1]
  const day = dateParts[2]
  if (parts.length < 2 || !parts[1]) {
    return `${month}-${day}`
  }
  const timeParts = parts[1].split(":")
  let hours = parseInt(timeParts[0] || "0", 10)
  const minutes = timeParts[1] || "00"
  const ampm = hours >= 12 ? "PM" : "AM"
  hours = hours % 12 || 12
  return `${month}-${day} ${hours}:${minutes} ${ampm}`
}

// Compact date-time: MM-DD h:mmA/P (e.g. 11-20 4:29P)
export function formatCompact(isoStr: string): string {
  if (!isoStr) return ""
  const parts = isoStr.split("T")
  const datePart = parts[0]
  const dateParts = datePart?.split("-")
  if (!dateParts || dateParts.length !== 3) return isoStr
  const month = dateParts[1]
  const day = dateParts[2]
  if (parts.length < 2 || !parts[1]) {
    return `${month}-${day}`
  }
  const timeParts = parts[1].split(":")
  let hours = parseInt(timeParts[0] || "0", 10)
  const minutes = timeParts[1] || "00"
  const ampm = hours >= 12 ? "P" : "A"
  hours = hours % 12 || 12
  return `${month}-${day} ${hours}:${minutes}${ampm}`
}

export function getPrevStatusIcon(status: string): string {
  switch (status) {
    case "Done": return "✕"
    case "Low": return "⏱"
    case "In use": return "●"
    default: return "—"
  }
}

// Format date only as MM-DD-YYYY
export function formatDisplayDateOnly(isoStr: string): string {
  if (!isoStr) return ""
  const datePart = isoStr.split("T")[0]
  const parts = datePart?.split("-")
  if (!parts || parts.length !== 3) return isoStr
  return `${parts[1]}-${parts[2]}-${parts[0]}`
}

export function getTodayFormatted(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${d.getFullYear()}`
}

// Day tracking helpers
function getLocalDateStr(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function isToday(isoStr: string): boolean {
  if (!isoStr) return false
  return isoStr.startsWith(getLocalDateStr())
}

function isYesterday(isoStr: string): boolean {
  if (!isoStr) return false
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const pad = (n: number) => String(n).padStart(2, "0")
  const ys = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`
  return isoStr.startsWith(ys)
}

export function dayChip(isoStr: string): string {
  if (!isoStr) return ""
  if (isToday(isoStr)) return "Today"
  if (isYesterday(isoStr)) return "Yesterday"
  const parts = isoStr.split("T")[0]?.split("-") || []
  if (parts.length >= 3) return `${parts[1]}-${parts[2]}`
  return ""
}

// Ready chip
export function readyChip(isoStr: string): { label: string; cls: string } {
  if (!isoStr) return { label: "—", cls: "" }
  const ms = new Date(isoStr).getTime()
  const nowMs = Date.now()
  if (isNaN(ms)) return { label: "—", cls: "" }
  const diffMs = ms - nowMs
  if (diffMs <= 0) return { label: "Ready now", cls: "ag-chip-green" }
  const hrs = diffMs / (1000 * 60 * 60)
  const totalMins = Math.floor(diffMs / (1000 * 60))
  const h = Math.floor(totalMins / 60)
  const m = totalMins % 60
  const label = h > 0 ? `${h}h ${m}m` : `${m}m`
  if (hrs <= 6) return { label: `Ready in ${label}`, cls: "ag-chip-amber" }
  return { label: `Ready in ${label}`, cls: "ag-chip-red" }
}

// Load custom agents from localStorage
function loadCustomAgents(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = getActiveLocalItem(AGENTS_STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return []
}

function saveCustomAgents(agents: string[]) {
  if (typeof window === "undefined") return
  try {
    setActiveLocalItem(AGENTS_STORAGE_KEY, JSON.stringify(agents))
  } catch {}
}

function loadSavedDefaultAgents(): string[] {
  if (typeof window === "undefined") return [...DEFAULT_AGENTS]
  try {
    const raw = getActiveLocalItem(SAVED_DEFAULT_AGENTS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const cleaned = Array.from(
          new Set(parsed.map((x: any) => (typeof x === "string" ? x.trim() : "")).filter(Boolean))
        )
        return cleaned
      }
    }
  } catch {}
  return [...DEFAULT_AGENTS]
}

function saveDefaultAgents(agents: string[]): void {
  if (typeof window === "undefined") return
  const cleaned = Array.from(
    new Set(agents.map((x) => (x || "").trim()).filter(Boolean))
  )
  try {
    setActiveLocalItem(SAVED_DEFAULT_AGENTS_KEY, JSON.stringify(cleaned))
  } catch {}
}

function getRowAgents(row?: TrackerRow | null): string[] {
  if (!row || !Array.isArray(row.lines)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const l of row.lines) {
    const ag = (l.agent || "").trim()
    if (ag && !seen.has(ag)) {
      seen.add(ag)
      out.push(ag)
    }
  }
  return out
}

function lineHasAgentData(line?: TrackerRowLine | null): boolean {
  if (!line) return false
  return Boolean(
    (line.status || "").trim() ||
      (line.usedOn || "").trim() ||
      (line.nextAvailable || "").trim()
  )
}

function createBlankLineForAgent(agent: string): TrackerRowLine {
  return {
    id: "l-" + Math.random().toString(36).substring(2, 9),
    googleAccount: "",
    usedOn: "",
    nextAvailable: "",
    status: "",
    notes: "",
    agent,
  }
}

function createDefaultLines(agentsList?: string[]): TrackerRowLine[] {
  const effective = agentsList !== undefined ? agentsList : loadSavedDefaultAgents()
  return effective.map((ag) => createBlankLineForAgent(ag))
}

function isGenericPlaceholderLabel(label: string): boolean {
  return /^Account\s+\d+$/i.test((label || "").trim())
}

function isGenericPlaceholderRoster(labels: string[]): boolean {
  const cleaned = labels.map((l) => (l || "").trim()).filter(Boolean)
  return cleaned.length === 0 || cleaned.every(isGenericPlaceholderLabel)
}

function readLocalSavedRoster(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = getActiveLocalItem(SAVED_ROSTER_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const cleaned = Array.from(
      new Set(parsed.map((x: any) => (typeof x === "string" ? x.trim() : "")).filter(Boolean))
    )
    return isGenericPlaceholderRoster(cleaned) ? [] : cleaned
  } catch {
    return []
  }
}

function writeLocalSavedRoster(labels: string[]): void {
  if (typeof window === "undefined") return
  const cleaned = Array.from(new Set(labels.map((l) => (l || "").trim()).filter(Boolean)))
  if (isGenericPlaceholderRoster(cleaned)) return
  try {
    setActiveLocalItem(SAVED_ROSTER_KEY, JSON.stringify(cleaned))
  } catch {}
}

function extractNonGenericLabels(tracker?: AccountTracker | null): string[] {
  if (!tracker || !Array.isArray(tracker.rows)) return []
  const labels = tracker.rows.map((r) => (r.label || "").trim()).filter(Boolean)
  return isGenericPlaceholderRoster(labels) ? [] : labels
}

function isTrackerUntouchedPlaceholder(tracker?: AccountTracker | null): boolean {
  if (!tracker || !Array.isArray(tracker.rows) || tracker.rows.length === 0) return false
  if ((tracker.trackerNotes || "").trim() !== "") return false
  const labels = tracker.rows.map((r) => (r.label || "").trim())
  if (!isGenericPlaceholderRoster(labels)) return false
  return tracker.rows.every((row) =>
    (row.lines || []).every(
      (line) =>
        !(line.usedOn || "").trim() &&
        !(line.nextAvailable || "").trim() &&
        !(line.status || "").trim() &&
        !(line.notes || "").trim() &&
        !(line.googleAccount || "").trim()
    )
  )
}

function createDefaultTracker(
  index: number,
  customLabels?: string[],
  resolveAgentsForAccount?: (label: string) => string[]
): AccountTracker {
  const effectiveLabels =
    customLabels && customLabels.length > 0
      ? customLabels
      : readLocalSavedRoster().length > 0
        ? readLocalSavedRoster()
        : DEFAULT_ROW_LABELS
  const fallbackAgents = loadSavedDefaultAgents()
  return {
    id: "tracker-" + Date.now() + "-" + index,
    title: `Tracker ${index + 1}`,
    appName: "",
    rows: effectiveLabels.map((label, rIdx) => {
      const acctAgents = resolveAgentsForAccount ? resolveAgentsForAccount(label) : fallbackAgents
      return {
        id: "r-" + rIdx + "-" + Math.random().toString(36).substring(2, 7),
        label,
        lines: createDefaultLines(acctAgents),
      }
    }),
    trackerNotes: "",
    day: toLocalIsoString(new Date()).slice(0, 10),
  }
}

// Migration helper
function migrateStorageData(rawObj: any): AgTrackerStorageData {
  if (!rawObj || !Array.isArray(rawObj.trackers)) {
    return {
      trackers: [
        createDefaultTracker(0),
        createDefaultTracker(1),
        createDefaultTracker(2),
        createDefaultTracker(3),
      ],
      activeTrackerIndex: 0,
      options: { customGoogleAccounts: [], accountResetHours: {} },
    }
  }

  const migratedTrackers = rawObj.trackers.map((tr: any) => ({
    ...tr,
    rows: (tr.rows || []).map((row: any, rIdx: number) => ({
      ...row,
      id: row.id || `row-${rIdx}-${(row.label || `acct-${rIdx}`).replace(/\s+/g, "_")}`,
      label: row.label || DEFAULT_ROW_LABELS[rIdx] || `Account ${rIdx + 1}`,
      lines: (row.lines || []).map((line: any, lIdx: number) => {
        let { usedOn, notes, nextAvailableDate, nextAvailable, status, agent } = line
        let currentNotes = notes || ""

        if (usedOn && typeof usedOn === "string" && usedOn.trim() !== "") {
          const isDatePattern = /^\d{4}-\d{2}-\d{2}/.test(usedOn.trim())
          if (!isDatePattern) {
            const entry = `Used On: ${usedOn.trim()}`
            currentNotes = currentNotes ? `${currentNotes}\n${entry}` : entry
            usedOn = ""
          }
        }

        const nextVal = nextAvailable || nextAvailableDate || ""

        // Auto-assign agent for migration: line 1 = Gemini, line 2 = Claude
        let migratedAgent = agent || ""
        if (!migratedAgent) {
          if (lIdx === 0) migratedAgent = "Gemini"
          else if (lIdx === 1) migratedAgent = "Claude"
          else migratedAgent = ""
        }

        let lineStatus = status || ""
        if (lineStatus === "Out") lineStatus = "Done"

        return {
          id: line.id || "l-" + Math.random().toString(36).substring(2, 9),
          googleAccount: line.googleAccount || "",
          usedOn: usedOn || "",
          nextAvailable: nextVal,
          status: lineStatus as LineStatus,
          notes: currentNotes,
          isCustomGoogleAccount: Boolean(line.isCustomGoogleAccount),
          agent: migratedAgent,
        }
      }),
    })),
  }))

  return {
    trackers: migratedTrackers
      .map((tr: any) => {
        if (tr.day) return tr
        // Find newest usedOn date across all lines
        let newestDate = ""
        for (const row of tr.rows || []) {
          for (const line of row.lines || []) {
            if (line.usedOn && line.usedOn > newestDate) newestDate = line.usedOn
          }
        }
        const day = newestDate ? newestDate.slice(0, 10) : toLocalIsoString(new Date()).slice(0, 10)
        return { ...tr, day }
      })
      .sort((a: any, b: any) => (a.day || "").localeCompare(b.day || "")),
    activeTrackerIndex: typeof rawObj.activeTrackerIndex === "number" ? rawObj.activeTrackerIndex : 0,
    options: {
      customGoogleAccounts: Array.isArray(rawObj.options?.customGoogleAccounts)
        ? rawObj.options.customGoogleAccounts
        : [],
      accountResetHours: rawObj.options?.accountResetHours || {},
    },
  }
}

// Convert any status === "Out" to "Done" recursively in object/arrays
function convertOutToDoneInObject(obj: any): any {
  if (!obj) return obj
  if (Array.isArray(obj)) {
    return obj.map(convertOutToDoneInObject)
  }
  if (typeof obj === "object") {
    const res: Record<string, any> = {}
    for (const k of Object.keys(obj)) {
      if (k === "status" && obj[k] === "Out") {
        res[k] = "Done"
      } else {
        res[k] = convertOutToDoneInObject(obj[k])
      }
    }
    return res
  }
  return obj
}

// One-time migration: every saved line, History snapshot, and carry-over record with status Out becomes Done
function checkAndMigrateOutStatus(storageData: AgTrackerStorageData): AgTrackerStorageData {
  if (typeof window === "undefined") return storageData
  try {
    const alreadyMigrated = getActiveLocalItem(OUT_MIGRATED_KEY)
    if (alreadyMigrated === "true") return storageData

    // 1. Migrate current trackers
    let hasAnyChanges = false
    const updatedTrackers = storageData.trackers.map((tracker) => ({
      ...tracker,
      rows: (tracker.rows || []).map((row) => ({
        ...row,
        lines: (row.lines || []).map((line) => {
          if (line.status === "Out") {
            hasAnyChanges = true
            return { ...line, status: "Done" as LineStatus }
          }
          return line
        }),
      })),
    }))

    // 2. Migrate History snapshots
    try {
      const historyRaw = getActiveLocalItem(HISTORY_STORAGE_KEY)
      if (historyRaw) {
        const historyArr = JSON.parse(historyRaw)
        if (Array.isArray(historyArr)) {
          const updatedHistory = historyArr.map((item: any) => convertOutToDoneInObject(item))
          setActiveLocalItem(HISTORY_STORAGE_KEY, JSON.stringify(updatedHistory))
        }
      }
    } catch (e) {
      console.warn("Failed to migrate history snapshots from Out to Done:", e)
    }

    // 3. Migrate Carryover data
    try {
      const carryoverRaw = getActiveLocalItem(CARRYOVER_STORAGE_KEY)
      if (carryoverRaw) {
        const carryoverObj = JSON.parse(carryoverRaw)
        if (carryoverObj && typeof carryoverObj === "object") {
          const updatedCarryover = convertOutToDoneInObject(carryoverObj)
          setActiveLocalItem(CARRYOVER_STORAGE_KEY, JSON.stringify(updatedCarryover))
        }
      }
    } catch (e) {
      console.warn("Failed to migrate carryover data from Out to Done:", e)
    }

    setActiveLocalItem(OUT_MIGRATED_KEY, "true")
    if (hasAnyChanges) {
      const nextData = { ...storageData, trackers: updatedTrackers }
      setActiveLocalItem(STORAGE_KEY, JSON.stringify(nextData))
      return nextData
    }
  } catch (err) {
    console.warn("Failed Out->Done status migration:", err)
  }
  return storageData
}

// One-time migration: append non-empty line notes to Tracker Notes as [Account – Agent – MM-DD-YYYY]: text
function checkAndMigrateLineNotes(storageData: AgTrackerStorageData): AgTrackerStorageData {
  if (typeof window === "undefined") return storageData
  try {
    const alreadyMigrated = getActiveLocalItem(NOTES_MIGRATED_KEY)
    if (alreadyMigrated === "true") return storageData

    let hasAnyChanges = false
    const updatedTrackers = storageData.trackers.map((tracker) => {
      const notesToAppend: string[] = []
      tracker.rows.forEach((row) => {
        row.lines.forEach((line) => {
          if (line.notes && line.notes.trim()) {
            const dateStr = line.usedOn ? formatDisplayDateOnly(line.usedOn) : getTodayFormatted()
            const agentStr = line.agent || "Unassigned"
            notesToAppend.push(`[${row.label} – ${agentStr} – ${dateStr}]: ${line.notes.trim()}`)
          }
        })
      })

      if (notesToAppend.length > 0) {
        hasAnyChanges = true
        const separator = tracker.trackerNotes && tracker.trackerNotes.trim() ? "\n\n" : ""
        return {
          ...tracker,
          trackerNotes: (tracker.trackerNotes ? tracker.trackerNotes + separator : "") + notesToAppend.join("\n\n"),
        }
      }
      return tracker
    })

    setActiveLocalItem(NOTES_MIGRATED_KEY, "true")
    if (hasAnyChanges) {
      const nextData = { ...storageData, trackers: updatedTrackers }
      setActiveLocalItem(STORAGE_KEY, JSON.stringify(nextData))
      return nextData
    }
  } catch (err) {
    console.warn("Failed line notes migration:", err)
  }
  return storageData
}

function getInitialData(): AgTrackerStorageData {
  if (typeof window !== "undefined") {
    try {
      const stored = getActiveLocalItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        const migrated = migrateStorageData(parsed)
        const notesMigrated = checkAndMigrateLineNotes(migrated)
        const res = checkAndMigrateOutStatus(notesMigrated)

        // Check if an active tab was remembered
        const rememberedTabId = getActiveLocalItem(ACTIVE_TAB_KEY)
        if (rememberedTabId && Array.isArray(res.trackers)) {
          const foundIdx = res.trackers.findIndex((t: any) => t.id === rememberedTabId)
          if (foundIdx >= 0) {
            res.activeTrackerIndex = foundIdx
          }
        }
        return res
      }
    } catch (err) {
      console.warn("Failed to read tracker data from localStorage:", err)
    }
  }

  const base = {
    trackers: [
      createDefaultTracker(0),
      createDefaultTracker(1),
      createDefaultTracker(2),
      createDefaultTracker(3),
    ],
    activeTrackerIndex: 0,
    options: {
      customGoogleAccounts: [],
      accountResetHours: {},
    },
  }
  return checkAndMigrateLineNotes(base)
}

interface AgAccountTrackerModalProps {
  isOpen: boolean
  onClose: () => void
  theme?: string
}

interface FullScreenNotesState {
  title: string
  value: string
  customCallback?: (val: string) => void
}

function loadExpandedRows(): Record<string, boolean> {
  if (typeof window !== "undefined") {
    try {
      const raw = getActiveLocalItem(EXPANDED_ROWS_KEY)
      if (raw) return JSON.parse(raw)
    } catch {}
  }
  return {}
}

function getTabDisplayName(tracker: AccountTracker): string {
  const dayDate = tracker.day ? tracker.day : toLocalIsoString(new Date()).slice(0, 10)
  const parts = dayDate.split("-")
  const dayFormatted = parts.length === 3 ? `${parts[1]}-${parts[2]}-${parts[0]}` : dayDate
  const app = tracker.appName?.trim() || ""
  if (!app) return dayFormatted
  const appTruncated = app.length > 14 ? app.slice(0, 14) + "…" : app
  return `${dayFormatted} – ${appTruncated}`
}

function getTabFullTitle(tracker: AccountTracker): string {
  const dayDate = tracker.day ? tracker.day : toLocalIsoString(new Date()).slice(0, 10)
  const parts = dayDate.split("-")
  const dayFormatted = parts.length === 3 ? `${parts[1]}-${parts[2]}-${parts[0]}` : dayDate
  const app = tracker.appName?.trim() || ""
  return app ? `${dayFormatted} – ${app}` : dayFormatted
}

function saveExpandedRows(map: Record<string, boolean>) {
  if (typeof window !== "undefined") {
    try {
      setActiveLocalItem(EXPANDED_ROWS_KEY, JSON.stringify(map))
    } catch {}
  }
}

// ============================================================
// SHARED STATUS COLOR / BADGE SOURCE OF TRUTH (PC, Mobile & Status Mode)
// ============================================================
function getStatusBadgeInfo(status: string | undefined): { className: string; label: string } {
  const raw = (status || "").trim()
  if (!raw) return { className: "ag-status-empty-chip", label: "Status" }
  const lower = raw.toLowerCase()
  if (lower === "in use" || lower === "inuse") {
    return { className: "ag-status-badge ag-status-inuse", label: "In use" }
  }
  if (lower === "low") {
    return { className: "ag-status-badge ag-status-low", label: "Low" }
  }
  if (lower === "done" || lower === "out") {
    return { className: "ag-status-badge ag-status-done", label: "Done" }
  }
  if (lower === "verify error") {
    return { className: "ag-status-badge ag-status-done", label: "Verify Error" }
  }
  return { className: "ag-status-badge ag-status-low", label: raw }
}

const CUSTOM_STATUSES_STORAGE_KEY = "slh_ag_custom_statuses_v1"

function loadCustomStatuses(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(CUSTOM_STATUSES_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? Array.from(new Set(parsed.map((x) => String(x || "").trim()).filter(Boolean)))
      : []
  } catch {
    return []
  }
}

function saveCustomStatuses(list: string[]) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(CUSTOM_STATUSES_STORAGE_KEY, JSON.stringify(list))
  } catch {
    // Ignore storage errors
  }
}

function renderStatusBadge(status: string | undefined) {
  const info = getStatusBadgeInfo(status)
  return <span className={info.className}>{info.label}</span>
}

// ============================================================
// ANCHORED STATUS POPUP MENU
// ============================================================
function StatusPopupMenu({
  pos,
  currentStatus,
  onSelect,
  onClose,
}: {
  pos: { top: number; left: number }
  currentStatus: string
  onSelect: (st: string) => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [customStatuses, setCustomStatuses] = useState<string[]>(loadCustomStatuses)
  const [addingCustom, setAddingCustom] = useState(false)
  const [customDraft, setCustomDraft] = useState("")

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [onClose])

  const builtInOptions: { label: string; value: string; color: string }[] = [
    { label: "In use", value: "In use", color: "#34d399" },
    { label: "Low", value: "Low", color: "#fbbf24" },
    { label: "Done", value: "Done", color: "#f87171" },
    { label: "Verify Error", value: "Verify Error", color: "#fb7185" },
    { label: "Clear", value: "", color: "#9ca3af" },
  ]

  const handleAddCustomStatus = () => {
    const clean = customDraft.trim()
    if (!clean) return
    const isBuiltIn = builtInOptions.some((o) => o.value.toLowerCase() === clean.toLowerCase())
    if (!isBuiltIn && !customStatuses.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      const next = [...customStatuses, clean]
      setCustomStatuses(next)
      saveCustomStatuses(next)
    }
    onSelect(clean)
    onClose()
  }

  const handleDeleteCustomStatus = (target: string) => {
    const next = customStatuses.filter((s) => s.toLowerCase() !== target.toLowerCase())
    setCustomStatuses(next)
    saveCustomStatuses(next)
    if (currentStatus.toLowerCase() === target.toLowerCase()) {
      onSelect("")
    }
  }

  const menuNode = (
    <div
      ref={menuRef}
      className="ag-status-popup-menu journal-root"
      style={{
        position: "fixed",
        top: Math.max(8, Math.min(pos.top, (typeof window !== "undefined" ? window.innerHeight : 800) - 290)),
        left: Math.max(8, Math.min(pos.left, (typeof window !== "undefined" ? window.innerWidth : 400) - 180)),
        minWidth: "165px",
        zIndex: 2147483100,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {builtInOptions.map((opt) => (
        <button
          key={opt.label}
          type="button"
          className={`ag-status-popup-item ${currentStatus === opt.value ? "active" : ""}`}
          onClick={() => {
            onSelect(opt.value)
            onClose()
          }}
        >
          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
          <span>{opt.label}</span>
        </button>
      ))}

      {customStatuses.length > 0 && (
        <div className="my-1 border-t border-slate-200/20 pt-1">
          {customStatuses.map((st) => (
            <div
              key={`custom-st-${st}`}
              className={`ag-status-popup-item flex items-center justify-between gap-1.5 ${
                currentStatus.toLowerCase() === st.toLowerCase() ? "active" : ""
              }`}
              style={{ paddingRight: "4px" }}
            >
              <button
                type="button"
                className="flex-1 min-w-0 flex items-center gap-2 text-left truncate cursor-pointer"
                onClick={() => {
                  onSelect(st)
                  onClose()
                }}
              >
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: "#a78bfa" }} />
                <span className="truncate">{st}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDeleteCustomStatus(st)
                }}
                aria-label={`Delete custom status ${st}`}
                title={`Delete "${st}"`}
                className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-1 border-t border-slate-200/20 pt-1">
        {!addingCustom ? (
          <button
            type="button"
            className="ag-status-popup-item text-sky-400 font-semibold"
            onClick={() => setAddingCustom(true)}
            aria-label="Add custom status"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span>Custom...</span>
          </button>
        ) : (
          <div className="p-1.5 space-y-1.5">
            <input
              type="text"
              value={customDraft}
              onChange={(e) => setCustomDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddCustomStatus()
              }}
              placeholder="New status..."
              aria-label="Custom status name"
              autoFocus
              className="w-full h-7 px-2 rounded bg-slate-900/90 border border-slate-500/50 text-xs text-white focus:outline-none focus:border-sky-400"
            />
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => {
                  setAddingCustom(false)
                  setCustomDraft("")
                }}
                className="px-2 py-0.5 rounded bg-slate-700/60 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!customDraft.trim()}
                onClick={handleAddCustomStatus}
                className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-[11px] font-bold text-white cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(menuNode, document.body) : menuNode
}

// ============================================================
// ACCOUNT NOTE POPOVER / BOTTOM SHEET (1 note per Google account)
// ============================================================
function AccountNotePopover({
  accountLabel,
  initialNote,
  noteUpdatedAt,
  anchorRect,
  isPhoneBottomSheet,
  showWhyStatus = false,
  rowChangedWithoutNote = false,
  agents = [],
  getStatusBadge,
  onChangeWhyStatus,
  onSave,
  onClose,
}: {
  accountLabel: string
  initialNote: string
  noteUpdatedAt?: string
  anchorRect: { top: number; bottom: number; left: number; right: number }
  isPhoneBottomSheet: boolean
  showWhyStatus?: boolean
  rowChangedWithoutNote?: boolean
  agents?: {
    name: string
    status: string
    statusReason: string
    statusNote: string
    statusNoteUpdatedAt?: string
  }[]
  getStatusBadge?: (st: string) => { label: string; className: string }
  onChangeWhyStatus?: (agentName: string, next: { reason: string; note: string }) => void
  onSave: (nextNote: string) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<string>(() => clampAccountNote(initialNote))
  const [selectedAgent, setSelectedAgent] = useState<string>(() => agents[0]?.name || "")
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const isDirty = draft !== clampAccountNote(initialNote)

  useEffect(() => {
    setDraft(clampAccountNote(initialNote))
  }, [accountLabel, initialNote])

  useEffect(() => {
    if (agents.length > 0 && !agents.some((a) => a.name === selectedAgent)) {
      setSelectedAgent(agents[0].name)
    }
  }, [accountLabel, agents, selectedAgent])

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      setPrefersReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    }
    if (!showWhyStatus) {
      const t = window.setTimeout(() => {
        textareaRef.current?.focus({ preventScroll: true })
      }, 10)
      return () => window.clearTimeout(t)
    }
  }, [accountLabel, showWhyStatus])

  const requestClose = useCallback(() => {
    if (isDirty) {
      if (typeof window !== "undefined" && !window.confirm("Discard unsaved note changes?")) {
        return
      }
    }
    onClose()
  }, [isDirty, onClose])

  useEffect(() => {
    function handleOutside(e: MouseEvent | TouchEvent) {
      const target = e.target as HTMLElement | null
      if (target?.closest?.("[data-radix-popper-content-wrapper]")) return
      if (panelRef.current && target && !panelRef.current.contains(target)) {
        requestClose()
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        const popperOpen = Boolean(document.querySelector("[data-radix-popper-content-wrapper]"))
        if (popperOpen) return
        e.stopPropagation()
        requestClose()
      }
    }
    document.addEventListener("mousedown", handleOutside)
    document.addEventListener("touchstart", handleOutside, { passive: true })
    document.addEventListener("keydown", handleKeyDown, true)
    return () => {
      document.removeEventListener("mousedown", handleOutside)
      document.removeEventListener("touchstart", handleOutside)
      document.removeEventListener("keydown", handleKeyDown, true)
    }
  }, [requestClose])

  const formattedLastEdited = useMemo(() => {
    if (!noteUpdatedAt) return "Not edited yet"
    const d = new Date(noteUpdatedAt)
    if (Number.isNaN(d.getTime())) return "Not edited yet"
    return `Last edited ${d.toLocaleString([], {
      month: "numeric",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })}`
  }, [noteUpdatedAt])

  const vw = typeof window !== "undefined" ? window.innerWidth : 390
  const vh = typeof window !== "undefined" ? window.innerHeight : 844
  const popW = showWhyStatus ? Math.min(296, vw - 16) : Math.min(280, vw - 16)
  const maxPopH = Math.min(Math.round(vh * 0.7), showWhyStatus ? 460 : 280)
  const estPopH = showWhyStatus ? Math.min(maxPopH, 410) : 250
  const openUp = anchorRect.bottom + estPopH + 8 > vh && anchorRect.top - estPopH - 8 >= 8
  const topPos = openUp
    ? Math.max(8, anchorRect.top - estPopH - 6)
    : Math.max(8, Math.min(anchorRect.bottom + 6, vh - estPopH - 8))
  const leftPos = Math.max(8, Math.min(anchorRect.right - popW, vw - popW - 8))

  const activeAgentInfo = agents.find((a) => a.name === selectedAgent) || agents[0]
  const activeBadge = activeAgentInfo && getStatusBadge ? getStatusBadge(activeAgentInfo.status) : null
  const needsReasonPrompt = Boolean(
    showWhyStatus &&
      activeAgentInfo &&
      !activeAgentInfo.statusReason?.trim() &&
      !activeAgentInfo.statusNote?.trim() &&
      (rowChangedWithoutNote ||
        activeAgentInfo.status === "Done" ||
        activeAgentInfo.status === "Out" ||
        /quota/i.test(activeAgentInfo.status))
  )

  const cardStyle: React.CSSProperties = isPhoneBottomSheet
    ? {
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        maxHeight: "70dvh",
        overflowY: "auto",
        overscrollBehavior: "contain",
        zIndex: 2147483150,
        backgroundColor: "#0f172a",
        borderTop: "1px solid rgba(56, 189, 248, 0.45)",
        borderTopLeftRadius: "16px",
        borderTopRightRadius: "16px",
        padding: "14px 14px calc(14px + env(safe-area-inset-bottom, 0px))",
        boxShadow: "0 -12px 32px rgba(0, 0, 0, 0.65)",
        color: "#f8fafc",
        transition: prefersReducedMotion ? "none" : "opacity 120ms ease",
      }
    : {
        position: "fixed",
        top: `${topPos}px`,
        left: `${leftPos}px`,
        width: `${popW}px`,
        maxHeight: `${maxPopH}px`,
        overflowY: "auto",
        overscrollBehavior: "contain",
        zIndex: 2147483150,
        backgroundColor: "#0f172a",
        border: "1px solid rgba(56, 189, 248, 0.45)",
        borderRadius: "12px",
        padding: "10px 12px",
        boxShadow: "0 14px 34px rgba(0, 0, 0, 0.72)",
        color: "#f8fafc",
        transition: prefersReducedMotion ? "none" : "opacity 120ms ease",
      }

  const node = (
    <>
      {isPhoneBottomSheet && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2147483140,
            backgroundColor: "rgba(2, 6, 23, 0.55)",
          }}
        />
      )}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={isPhoneBottomSheet ? true : undefined}
        aria-label={`Account note for ${accountLabel}`}
        data-ag-status-note-popover="true"
        className="journal-root"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
            <StickyNote className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span style={{ fontWeight: 700, fontSize: "0.86rem", color: "#f8fafc", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {accountLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close note editor"
            title="Close"
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "6px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#cbd5e1",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {showWhyStatus && activeAgentInfo && (
          <div
            style={{
              marginBottom: "10px",
              paddingBottom: "10px",
              borderBottom: "1px solid rgba(255, 255, 255, 0.12)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap", marginBottom: "6px" }}>
              <span style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "#7dd3fc" }}>
                Why this status
              </span>
              {needsReasonPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    const trigger = document.querySelector("#ag-status-mode-reason-trigger button") as HTMLButtonElement | null
                    trigger?.focus()
                    trigger?.click()
                  }}
                  aria-label={`Add a reason for ${accountLabel}`}
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    color: "#fcd34d",
                    background: "rgba(245, 158, 11, 0.16)",
                    border: "1px solid rgba(245, 158, 11, 0.4)",
                    borderRadius: "9999px",
                    padding: "1px 7px",
                    cursor: "pointer",
                  }}
                >
                  Add a reason
                </button>
              )}
            </div>

            {agents.length > 1 && (
              <div role="tablist" aria-label="Select agent for status reason" style={{ display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap", marginBottom: "6px" }}>
                {agents.map((ag) => {
                  const active = ag.name === activeAgentInfo.name
                  return (
                    <button
                      key={`note-ag-${ag.name}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-label={`Switch to ${ag.name}`}
                      onClick={() => setSelectedAgent(ag.name)}
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: "9999px",
                        background: active ? "rgba(56, 189, 248, 0.22)" : "rgba(255,255,255,0.05)",
                        border: active ? "1px solid rgba(56, 189, 248, 0.7)" : "1px solid rgba(255,255,255,0.12)",
                        color: active ? "#bae6fd" : "#94a3b8",
                        cursor: "pointer",
                      }}
                    >
                      {ag.name}
                    </button>
                  )
                })}
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
              <span style={{ fontSize: "0.76rem", fontWeight: 700, color: activeAgentInfo.name === "Gemini" ? "#60a5fa" : "#a78bfa" }}>
                {activeAgentInfo.name}
              </span>
              {activeBadge && (
                <span className={activeBadge.className} style={{ fontSize: "0.68rem", padding: "2px 8px", pointerEvents: "none" }}>
                  {activeBadge.label}
                </span>
              )}
            </div>

            <AgStatusNoteEditor
              compact
              triggerId="ag-status-mode-reason-trigger"
              accountLabel={accountLabel}
              reason={activeAgentInfo.statusReason}
              note={activeAgentInfo.statusNote}
              updatedAt={activeAgentInfo.statusNoteUpdatedAt}
              onChange={(next) => onChangeWhyStatus?.(activeAgentInfo.name, next)}
              onClose={requestClose}
            />
          </div>
        )}

        {showWhyStatus && (
          <div style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "#fbbf24", marginBottom: "4px" }}>
            Account note
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={isPhoneBottomSheet ? 4 : 3}
          maxLength={AG_ACCOUNT_NOTE_MAX_LEN}
          value={draft}
          onChange={(e) => setDraft(clampAccountNote(e.target.value))}
          placeholder="Usage % left or account note..."
          aria-label={`Note for ${accountLabel}`}
          style={{
            width: "100%",
            boxSizing: "border-box",
            resize: "none",
            borderRadius: "8px",
            border: "1px solid rgba(148, 163, 184, 0.35)",
            backgroundColor: "#020617",
            color: "#f8fafc",
            fontSize: "0.82rem",
            lineHeight: 1.4,
            padding: "8px 9px",
            outline: "none",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "4px", fontSize: "0.68rem", color: "#94a3b8" }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {formattedLastEdited}
          </span>
          <span style={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
            {draft.length}/{AG_ACCOUNT_NOTE_MAX_LEN}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", marginTop: "8px" }}>
          <button
            type="button"
            onClick={() => {
              setDraft("")
              textareaRef.current?.focus({ preventScroll: true })
            }}
            disabled={draft.length === 0}
            aria-label={`Clear note for ${accountLabel}`}
            style={{
              height: "32px",
              padding: "0 10px",
              borderRadius: "7px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.14)",
              color: draft.length === 0 ? "#64748b" : "#e2e8f0",
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: draft.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            Clear
          </button>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            style={{
              height: "32px",
              padding: "0 10px",
              borderRadius: "7px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.14)",
              color: "#cbd5e1",
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(clampAccountNote(draft))
              onClose()
            }}
            aria-label={`Save note for ${accountLabel}`}
            style={{
              height: "32px",
              padding: "0 12px",
              borderRadius: "7px",
              background: "#0284c7",
              border: "1px solid rgba(56, 189, 248, 0.7)",
              color: "#ffffff",
              fontSize: "0.75rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Save
          </button>
        </div>
      </div>
    </>
  )

  return typeof document !== "undefined" ? createPortal(node, document.body) : node
}

// ============================================================
// AGENT COMBOBOX (standalone helper)
// ============================================================
function AgentCombobox({
  value,
  customAgents,
  onChangeAgent,
  onCustomAgentsChange,
}: {
  value: string
  customAgents: string[]
  onChangeAgent: (v: string) => void
  onCustomAgentsChange: (agents: string[]) => void
}) {
  const [showCustomInput, setShowCustomInput] = useState(false)
  const [customInput, setCustomInput] = useState("")
  const [showManage, setShowManage] = useState(false)
  const [editingAgent, setEditingAgent] = useState<{ original: string; current: string } | null>(null)

  const allAgentOptions = [...DEFAULT_AGENTS, ...customAgents]

  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const val = e.target.value
    if (val === "__other__") {
      setShowCustomInput(true)
    } else if (val === "__manage__") {
      setShowManage(true)
    } else {
      setShowCustomInput(false)
      onChangeAgent(val)
    }
  }

  function commitCustom() {
    const trimmed = customInput.trim()
    if (!trimmed) return
    if (!allAgentOptions.includes(trimmed)) {
      const updated = [...customAgents, trimmed]
      onCustomAgentsChange(updated)
    }
    onChangeAgent(trimmed)
    setShowCustomInput(false)
    setCustomInput("")
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
      {showManage && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 200000,
            background: "rgba(0,0,0,0.75)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={() => setShowManage(false)}
        >
          <div
            style={{
              background: "var(--card, #1e1e1e)",
              border: "1px solid var(--border, rgba(255,255,255,0.2))",
              borderRadius: "0.5rem",
              padding: "1rem",
              minWidth: "300px",
              maxWidth: "400px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <strong>Manage Agent Options</strong>
              <button type="button" className="ag-tracker-btn ag-tracker-btn-icon" onClick={() => setShowManage(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {customAgents.length === 0 && (
              <p style={{ fontSize: "0.75rem", color: "var(--muted-foreground, #9ca3af)" }}>No custom agents yet.</p>
            )}
            {customAgents.map((ag) => (
              <div key={ag} style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.4rem" }}>
                {editingAgent?.original === ag ? (
                  <>
                    <input
                      className="ag-tracker-input"
                      style={{ flex: 1, fontSize: "0.8125rem", padding: "0.2rem 0.4rem" }}
                      value={editingAgent.current}
                      onChange={(e) => setEditingAgent({ ...editingAgent, current: e.target.value })}
                    />
                    <button
                      type="button"
                      className="ag-tracker-btn ag-tracker-btn-primary"
                      style={{ padding: "0.2rem 0.5rem", fontSize: "0.75rem" }}
                      onClick={() => {
                        const trimmed = editingAgent.current.trim()
                        if (!trimmed) return
                        const updated = customAgents.map((a) => (a === ag ? trimmed : a))
                        onCustomAgentsChange(updated)
                        if (value === ag) onChangeAgent(trimmed)
                        setEditingAgent(null)
                      }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="ag-tracker-btn"
                      style={{ padding: "0.2rem 0.5rem", fontSize: "0.75rem" }}
                      onClick={() => setEditingAgent(null)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <span style={{ flex: 1, fontSize: "0.875rem" }}>{ag}</span>
                    <button
                      type="button"
                      className="ag-tracker-btn ag-tracker-btn-icon"
                      onClick={() => setEditingAgent({ original: ag, current: ag })}
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      className="ag-tracker-btn ag-tracker-btn-danger ag-tracker-btn-icon"
                      onClick={() => {
                        const updated = customAgents.filter((a) => a !== ag)
                        onCustomAgentsChange(updated)
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            ))}
            <button
              type="button"
              className="ag-tracker-btn ag-tracker-btn-primary"
              style={{ marginTop: "0.75rem", width: "100%", justifyContent: "center" }}
              onClick={() => setShowManage(false)}
            >
              Done
            </button>
          </div>
        </div>
      )}

      <select
        className="ag-tracker-select"
        style={{ fontSize: "0.75rem", padding: "0.2rem 0.3rem" }}
        value={allAgentOptions.includes(value) ? value : (value ? "__other_val__" : "")}
        onChange={handleSelectChange}
      >
        <option value="">(None)</option>
        {allAgentOptions.map((ag) => (
          <option key={ag} value={ag}>{ag}</option>
        ))}
        {value && !allAgentOptions.includes(value) && (
          <option value="__other_val__">{value}</option>
        )}
        <option value="__other__">Other… (type custom)</option>
        <option value="__manage__">Manage options…</option>
      </select>

      {showCustomInput && (
        <div style={{ display: "flex", gap: "4px" }}>
          <input
            className="ag-tracker-input"
            style={{ fontSize: "0.75rem", padding: "0.2rem 0.4rem", flex: 1 }}
            placeholder="Custom agent name..."
            value={customInput}
            autoFocus
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitCustom()
              if (e.key === "Escape") { setShowCustomInput(false); setCustomInput("") }
            }}
          />
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-primary"
            style={{ padding: "0.2rem 0.5rem", fontSize: "0.75rem" }}
            onClick={commitCustom}
          >
            OK
          </button>
        </div>
      )}
    </div>
  )
}

// ============================================================
// DATE EDIT POPOVER — portal-rendered, anchored to clicked cell
// ============================================================
function DateEditPopover({
  field,
  initialVal,
  pos,
  onSave,
  onClose,
}: {
  field: "usedOn" | "nextAvailable"
  initialVal: string
  pos: { top: number; left: number }
  onSave: (val: string) => void
  onClose: () => void
}) {
  const popRef = useRef<HTMLDivElement>(null)
  const [dtVal, setDtVal] = useState(initialVal)

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (popRef.current && !popRef.current.contains(e.target as Node)) onClose()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("mousedown", onMouseDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [onClose])

  function applyPreset(preset: string) {
    const now = new Date()
    let d: Date | null = null
    if (preset === "Time-Stamp") d = now
    else if (preset === "In 1 hour") d = new Date(now.getTime() + 3600000)
    else if (preset === "In 6 hours") d = new Date(now.getTime() + 6 * 3600000)
    else if (preset === "In 12 hours") d = new Date(now.getTime() + 12 * 3600000)
    else if (preset === "In 24 hours") d = new Date(now.getTime() + 24 * 3600000)
    else if (preset === "Tomorrow (same time)") d = new Date(now.getTime() + 24 * 3600000)
    else if (preset === "In 7 days") d = new Date(now.getTime() + 7 * 24 * 3600000)
    else if (preset === "Clear") { onSave(""); onClose(); return }
    if (d) { const v = toLocalIsoString(d); setDtVal(v); onSave(v); onClose() }
  }

  const usedOnPresets = ["Time-Stamp", "Clear"]
  const nextAvailPresets = ["Time-Stamp", "In 1 hour", "In 6 hours", "In 12 hours", "In 24 hours", "Tomorrow (same time)", "In 7 days", "Clear"]
  const presets = field === "usedOn" ? usedOnPresets : nextAvailPresets

  const safeTop = Math.min(pos.top, window.innerHeight - 220)
  const safeLeft = Math.min(pos.left, window.innerWidth - 240)

  const root = (typeof document !== "undefined" && (document.querySelector(".journal-root") as HTMLElement | null)) || document.body

  return createPortal(
    <div
      ref={popRef}
      className="ag-date-popover"
      style={{ position: "fixed", top: safeTop, left: safeLeft, zIndex: 100003 }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          {field === "usedOn" ? "Used On" : "Next Available"}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              className="ag-tracker-btn"
              style={{ fontSize: "0.7rem", padding: "2px 7px", whiteSpace: "nowrap" }}
              onClick={() => applyPreset(p)}
            >
              {p}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
          <input
            type="datetime-local"
            className="ag-tracker-input"
            style={{ fontSize: "0.7rem", padding: "2px 4px", flex: 1 }}
            value={dtVal}
            onChange={(e) => setDtVal(e.target.value)}
          />
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-primary"
            style={{ fontSize: "0.7rem", padding: "2px 8px", whiteSpace: "nowrap" }}
            onClick={() => { if (dtVal) { onSave(dtVal); onClose() } }}
          >
            Set
          </button>
        </div>
      </div>
    </div>,
    root
  )
}

// ============================================================
// COMPACT SUB-ROW for a single agent in an account block
// ============================================================
function AgentSubRow({
  agentName,
  row,
  rIdx,
  onStartAgent,
  onDoneAgent,
  onOpenStatusMenu,
  onEditDate,
  onNoteIcon,
  onRemoveAgent,
}: {
  agentName: string
  row: TrackerRow
  rIdx: number
  onStartAgent: (rIdx: number, agentName: string) => void
  onDoneAgent: (rIdx: number, agentName: string) => void
  onOpenStatusMenu: (rIdx: number, agentName: string, rect: DOMRect) => void
  onEditDate: (rIdx: number, agentName: string, field: "usedOn" | "nextAvailable", rect: DOMRect) => void
  onNoteIcon: (rIdx: number, agentName: string) => void
  onRemoveAgent?: (rIdx: number, agentName: string) => void
}) {
  const agentLines = row.lines.filter((l) => l.agent === agentName)
  // Newest non-empty Used On
  let newestUsedOn = ""
  // Newest non-empty Next Available
  let newestNextAvail = ""
  let latestStatus: LineStatus = ""

  for (const line of agentLines) {
    if (line.usedOn && (!newestUsedOn || line.usedOn > newestUsedOn)) {
      newestUsedOn = line.usedOn
    }
    if (line.nextAvailable && (!newestNextAvail || line.nextAvailable > newestNextAvail)) {
      newestNextAvail = line.nextAvailable
    }
    if (line.status) {
      latestStatus = line.status
    }
  }

  const dc = newestUsedOn ? dayChip(newestUsedOn) : ""
  const rc = newestNextAvail ? readyChip(newestNextAvail) : { label: "—", cls: "" }

  const statusBtnRef = useRef<HTMLButtonElement>(null)

  const usedOnTdRef = useRef<HTMLTableCellElement>(null)
  const nextAvailTdRef = useRef<HTMLTableCellElement>(null)

  return (
    <>
      {/* Agent name */}
      <td className="ag-subrow-td" style={{ width: "70px", minWidth: "70px", maxWidth: "70px", whiteSpace: "nowrap" }}>
        <span
          style={{
            fontSize: "0.8125rem",
            fontWeight: 700,
            color: agentName === "Gemini" ? "#60a5fa" : agentName === "Claude" ? "#a78bfa" : "#6ee7b7",
          }}
        >
          {agentName}
        </span>
      </td>

      {/* Status badge - clickable opens menu */}
      <td className="ag-subrow-td" style={{ width: "90px", minWidth: "90px", maxWidth: "90px" }}>
        <button
          ref={statusBtnRef}
          type="button"
          className="ag-status-trigger-btn"
          onClick={() => {
            if (statusBtnRef.current) {
              onOpenStatusMenu(rIdx, agentName, statusBtnRef.current.getBoundingClientRect())
            }
          }}
          title="Click to change status"
        >
          {renderStatusBadge(latestStatus)}
        </button>
      </td>

      {/* Used On + day chip — click to edit */}
      <td
        ref={usedOnTdRef}
        className="ag-subrow-td ag-date-clickable"
        style={{ width: "220px", minWidth: "220px", maxWidth: "220px", whiteSpace: "nowrap" }}
        title="Click to edit Used On date"
        onClick={() => {
          if (usedOnTdRef.current) {
            onEditDate(rIdx, agentName, "usedOn", usedOnTdRef.current.getBoundingClientRect())
          }
        }}
      >
        {!newestUsedOn ? (
          <span style={{ color: "#4b5563" }}>—</span>
        ) : (
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "nowrap" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 500, whiteSpace: "nowrap" }}>
              {formatDisplayDateTime(newestUsedOn)}
            </span>
            {dc && (
              <span className={`ag-day-chip ${dc === "Today" ? "ag-day-today" : "ag-day-yesterday"}`}>
                {dc}
              </span>
            )}
          </span>
        )}
      </td>

      {/* Next Available + ready chip — click to edit */}
      <td
        ref={nextAvailTdRef}
        className="ag-subrow-td ag-date-clickable"
        style={{ width: "270px", minWidth: "270px", maxWidth: "270px", whiteSpace: "nowrap" }}
        title="Click to edit Next Available date"
        onClick={() => {
          if (nextAvailTdRef.current) {
            onEditDate(rIdx, agentName, "nextAvailable", nextAvailTdRef.current.getBoundingClientRect())
          }
        }}
      >
        {!newestNextAvail ? (
          <span style={{ color: "#4b5563" }}>—</span>
        ) : (
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "nowrap" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 500, whiteSpace: "nowrap" }}>
              {formatDisplayDateTime(newestNextAvail)}
            </span>
            {rc.label !== "—" && (
              <span className={`ag-ready-chip ${rc.cls}`}>{rc.label}</span>
            )}
          </span>
        )}
      </td>

      {/* Start / Done / Note / Remove buttons */}
      <td className="ag-subrow-td" style={{ width: "110px", minWidth: "110px", maxWidth: "110px" }}>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          <button
            type="button"
            className="ag-subrow-btn ag-subrow-btn-start"
            title={`Start ${agentName} for ${row.label} (Sets In use + now)`}
            onClick={() => onStartAgent(rIdx, agentName)}
          >
            <Play className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="ag-subrow-btn ag-subrow-btn-done"
            title={`Mark ${agentName} Done for ${row.label}`}
            onClick={() => onDoneAgent(rIdx, agentName)}
          >
            <CheckCircle className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="ag-subrow-btn"
            title={`Add note for ${row.label} – ${agentName}`}
            style={{ background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.3)", borderRadius: "4px", padding: "2px 3px", cursor: "pointer", display: "flex", alignItems: "center" }}
            onClick={() => onNoteIcon && onNoteIcon(rIdx, agentName)}
          >
            <StickyNote className="h-3 w-3" style={{ color: "#a78bfa" }} />
          </button>
          {onRemoveAgent && (
            <button
              type="button"
              className="ag-subrow-btn"
              title={`Remove ${agentName} from ${row.label}`}
              aria-label={`Remove ${agentName} from ${row.label}`}
              style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: "4px", padding: "2px 3px", cursor: "pointer", display: "flex", alignItems: "center" }}
              onClick={() => onRemoveAgent(rIdx, agentName)}
            >
              <X className="h-3 w-3" style={{ color: "#fca5a5" }} />
            </button>
          )}
        </div>
      </td>
    </>
  )
}

// ============================================================
// EXPANDED ROW SECTION (one compact row per line, NO NOTES)
// ============================================================
function ExpandedRowSection({
  row,
  rIdx,
  customAgents,
  googleAccountOptions,
  onAddLine,
  onAddAgentLine,
  onDeleteLine,
  onUpdateLine,
  onUsedOnChoice,
  onNextAvailableChoice,
  onLabelChange,
  onCollapse,
  onDeleteAccount,
  onCustomAgentsChange,
}: {
  row: TrackerRow
  rIdx: number
  customAgents: string[]
  googleAccountOptions: string[]
  onAddLine: (rIdx: number) => void
  onAddAgentLine: (rIdx: number, agentName: string) => void
  onDeleteLine: (rIdx: number, lIdx: number) => void
  onUpdateLine: (rIdx: number, lIdx: number, field: keyof TrackerRowLine, value: any) => void
  onUsedOnChoice: (rIdx: number, lIdx: number, choice: string) => void
  onNextAvailableChoice: (rIdx: number, lIdx: number, choice: string) => void
  onLabelChange: (rIdx: number, label: string) => void
  onCollapse: () => void
  onDeleteAccount?: (rIdx: number) => void
  onCustomAgentsChange: (agents: string[]) => void
}) {
  const [addAgentOpen, setAddAgentOpen] = useState(false)
  const [agentSelectVal, setAgentSelectVal] = useState("Gemini")
  const [otherAgentInput, setOtherAgentInput] = useState("")
  const allChoices = Array.from(new Set([...DEFAULT_AGENTS, ...customAgents]))

  const commitAddAgent = () => {
    const chosen = agentSelectVal === "__other__" ? otherAgentInput.trim() : agentSelectVal.trim()
    if (!chosen) return
    if (agentSelectVal === "__other__" && !allChoices.includes(chosen)) {
      onCustomAgentsChange([...customAgents, chosen])
    }
    onAddAgentLine(rIdx, chosen)
    setOtherAgentInput("")
    setAddAgentOpen(false)
  }

  return (
    <div className="ag-expanded-section">
      {/* Row label editor */}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.5rem" }}>
        <span style={{ fontSize: "0.75rem", color: "var(--muted-foreground, #9ca3af)" }}>Row label:</span>
        <input
          className="ag-tracker-input"
          style={{ fontWeight: 700, fontSize: "0.875rem", maxWidth: "200px" }}
          value={row.label}
          onChange={(e) => onLabelChange(rIdx, e.target.value)}
          title="Edit row label"
        />
        <button
          type="button"
          className="ag-tracker-btn"
          onClick={() => onAddLine(rIdx)}
          title="Add a blank line to this account"
          style={{ fontSize: "0.75rem", padding: "0.2rem 0.5rem" }}
        >
          <Plus className="h-3 w-3" /> Add Line
        </button>
        <button
          type="button"
          className="ag-tracker-btn"
          onClick={() => setAddAgentOpen((v) => !v)}
          title="Add an AI agent line (Gemini, Claude, or Other...) with blank status/dates"
          style={{ fontSize: "0.75rem", padding: "0.2rem 0.5rem", borderColor: "rgba(96, 165, 250, 0.35)", color: "#93c5fd" }}
        >
          <Bot className="h-3 w-3" /> Add agent
        </button>
        {onDeleteAccount && (
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-danger"
            onClick={() => onDeleteAccount(rIdx)}
            title={`Delete account "${row.label}"`}
            aria-label={`Delete account ${row.label}`}
            style={{
              fontSize: "0.75rem",
              padding: "0.2rem 0.5rem",
              borderColor: "rgba(244, 63, 94, 0.45)",
              color: "#fda4af",
              background: "rgba(244, 63, 94, 0.12)",
            }}
          >
            <Trash2 className="h-3 w-3" /> Delete Account
          </button>
        )}
        <button
          type="button"
          className="ag-tracker-btn"
          onClick={onCollapse}
          title="Collapse row editor"
          style={{ fontSize: "0.75rem", padding: "0.2rem 0.5rem", marginLeft: "auto" }}
        >
          <ChevronUp className="h-3.5 w-3.5" /> Collapse Row
        </button>
      </div>

      {addAgentOpen && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.4rem",
            padding: "0.45rem 0.6rem",
            marginBottom: "0.5rem",
            borderRadius: "6px",
            background: "rgba(59, 130, 246, 0.08)",
            border: "1px solid rgba(59, 130, 246, 0.25)",
          }}
        >
          <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "#93c5fd" }}>Pick agent:</span>
          <select
            className="ag-tracker-select"
            style={{ fontSize: "0.75rem", padding: "0.2rem 0.45rem", maxWidth: "160px" }}
            value={agentSelectVal}
            onChange={(e) => setAgentSelectVal(e.target.value)}
            title="Select an agent to add"
          >
            {allChoices.map((ag) => (
              <option key={ag} value={ag}>{ag}</option>
            ))}
            <option value="__other__">Other...</option>
          </select>
          {agentSelectVal === "__other__" && (
            <input
              type="text"
              className="ag-tracker-input"
              style={{ fontSize: "0.75rem", padding: "0.2rem 0.45rem", maxWidth: "160px" }}
              placeholder="Type agent name..."
              value={otherAgentInput}
              onChange={(e) => setOtherAgentInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  commitAddAgent()
                }
              }}
              autoFocus
            />
          )}
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-primary"
            style={{ fontSize: "0.75rem", padding: "0.2rem 0.55rem" }}
            onClick={commitAddAgent}
          >
            <Check className="h-3 w-3" /> Add
          </button>
          <button
            type="button"
            className="ag-tracker-btn"
            style={{ fontSize: "0.75rem", padding: "0.2rem 0.45rem" }}
            onClick={() => setAddAgentOpen(false)}
          >
            Cancel
          </button>
        </div>
      )}

      {row.lines.length === 0 ? (
        <div style={{ fontSize: "0.75rem", color: "#9ca3af", padding: "0.35rem 0" }}>
          No agents on this account yet. Click <strong>Add agent</strong> above to add one.
        </div>
      ) : (
        row.lines.map((line, lIdx) => (
          <div key={line.id} className="ag-expanded-line-row">
            {/* Line number + delete icon */}
            <div style={{ display: "flex", alignItems: "center", gap: "3px", minWidth: "55px", flexShrink: 0 }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--muted-foreground, #9ca3af)", width: "16px" }}>
                #{lIdx + 1}
              </span>
              <button
                type="button"
                className="ag-tracker-btn ag-tracker-btn-danger ag-tracker-btn-icon"
                onClick={() => onDeleteLine(rIdx, lIdx)}
                title={line.agent ? `Delete ${line.agent} line` : "Delete line"}
                style={{ padding: "2px" }}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>

          {/* Agent combobox */}
          <div style={{ minWidth: "125px", flexShrink: 0 }}>
            <AgentCombobox
              value={line.agent || ""}
              customAgents={customAgents}
              onChangeAgent={(v) => onUpdateLine(rIdx, lIdx, "agent", v)}
              onCustomAgentsChange={onCustomAgentsChange}
            />
          </div>

          {/* Google Account select (uncut full values) */}
          <div style={{ minWidth: "140px", flexShrink: 0 }}>
            {line.isCustomGoogleAccount ? (
              <div style={{ display: "flex", gap: "3px" }}>
                <input
                  className="ag-tracker-input"
                  style={{ fontSize: "0.75rem", padding: "0.2rem 0.4rem" }}
                  placeholder="Custom..."
                  value={line.googleAccount}
                  onChange={(e) => onUpdateLine(rIdx, lIdx, "googleAccount", e.target.value)}
                />
                <button
                  type="button"
                  className="ag-tracker-btn ag-tracker-btn-icon"
                  onClick={() => onUpdateLine(rIdx, lIdx, "isCustomGoogleAccount", false)}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <select
                className="ag-tracker-select"
                style={{ fontSize: "0.75rem", padding: "0.2rem 0.3rem", width: "100%" }}
                value={line.googleAccount}
                onChange={(e) => {
                  const val = e.target.value
                  if (val === "__custom__") {
                    onUpdateLine(rIdx, lIdx, "isCustomGoogleAccount", true)
                  } else {
                    onUpdateLine(rIdx, lIdx, "googleAccount", val)
                  }
                }}
              >
                <option value="">(Account)</option>
                {googleAccountOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
                <option value="__custom__">Other…</option>
              </select>
            )}
          </div>

          {/* Status select */}
          <div style={{ minWidth: "84px", flexShrink: 0 }}>
            <select
              className="ag-tracker-select"
              style={{ fontSize: "0.75rem", padding: "0.2rem 0.3rem" }}
              value={line.status || ""}
              onChange={(e) => onUpdateLine(rIdx, lIdx, "status", e.target.value)}
            >
              <option value="">(Status)</option>
              <option value="In use">In use</option>
              <option value="Low">Low</option>
              <option value="Done">Done</option>
            </select>
          </div>

          {/* Used On: quick choice + datetime picker */}
          <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: "190px", flexShrink: 0 }}>
            <div style={{ display: "flex", gap: "3px" }}>
              <select
                className="ag-tracker-select"
                style={{ fontSize: "0.7rem", padding: "0.15rem 0.25rem", width: "85px" }}
                defaultValue=""
                onChange={(e) => { onUsedOnChoice(rIdx, lIdx, e.target.value); e.target.value = "" }}
              >
                <option value="" disabled>Used Quick…</option>
                <option value="Time-Stamp">Time-Stamp</option>
                <option value="Clear">Clear</option>
              </select>
              <input
                type="datetime-local"
                className="ag-tracker-input"
                style={{ fontSize: "0.7rem", padding: "0.15rem 0.25rem", flex: 1 }}
                value={line.usedOn}
                onChange={(e) => onUpdateLine(rIdx, lIdx, "usedOn", e.target.value)}
              />
            </div>
            {line.usedOn && (
              <span style={{ fontSize: "0.65rem", color: "var(--muted-foreground, #9ca3af)", whiteSpace: "nowrap" }}>
                {formatDisplayDateTime(line.usedOn)} {dayChip(line.usedOn) ? `(${dayChip(line.usedOn)})` : ""}
              </span>
            )}
          </div>

          {/* Next Available: quick choice + datetime picker */}
          <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: "220px", flexShrink: 0 }}>
            <div style={{ display: "flex", gap: "3px" }}>
              <select
                className="ag-tracker-select"
                style={{ fontSize: "0.7rem", padding: "0.15rem 0.25rem", width: "85px" }}
                defaultValue=""
                onChange={(e) => { onNextAvailableChoice(rIdx, lIdx, e.target.value); e.target.value = "" }}
              >
                <option value="" disabled>Next Quick…</option>
                <option value="Time-Stamp">Time-Stamp</option>
                <option value="In 1 hour">In 1 hour</option>
                <option value="In 6 hours">In 6 hours</option>
                <option value="In 12 hours">In 12 hours</option>
                <option value="In 24 hours">In 24 hours</option>
                <option value="Tomorrow (same time)">Tomorrow</option>
                <option value="In 7 days">In 7 days</option>
                <option value="Clear">Clear</option>
              </select>
              <input
                type="datetime-local"
                className="ag-tracker-input"
                style={{ fontSize: "0.7rem", padding: "0.15rem 0.25rem", flex: 1 }}
                value={line.nextAvailable}
                onChange={(e) => onUpdateLine(rIdx, lIdx, "nextAvailable", e.target.value)}
              />
            </div>
            {line.nextAvailable && (
              <span style={{ fontSize: "0.65rem", color: "var(--muted-foreground, #9ca3af)", whiteSpace: "nowrap" }}>
                {formatDisplayDateTime(line.nextAvailable)} ({readyChip(line.nextAvailable).label})
              </span>
            )}
          </div>
        </div>
        ))
      )}
    </div>
  )
}

// ============================================================
// CURRENT APP MODAL & HELPERS
// ============================================================
function parseRequestDateMs(val?: string): number {
  if (!val) return 0
  const m = String(val).match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (m) {
    const d = new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]))
    return Number.isNaN(d.getTime()) ? 0 : d.getTime()
  }
  const d = new Date(val)
  return Number.isNaN(d.getTime()) ? 0 : d.getTime()
}

function toLocalHostHref(val: string): string {
  if (!val || val.trim() === "" || val === "—") return ""
  const t = val.trim()
  if (/^https?:\/\//i.test(t)) return t
  if (/^\d+$/.test(t)) return `http://localhost:${t}`
  if (/^localhost/i.test(t)) return `http://${t}`
  return `http://${t}`
}

function toPublishedHref(val: string): string {
  if (!val || val.trim() === "" || val === "—") return ""
  const t = val.trim()
  if (/^https?:\/\//i.test(t)) return t
  return `https://${t}`
}

interface CurrentAppModalProps {
  isOpen: boolean
  onClose: () => void
  theme?: string
}

export function CurrentAppModal({ isOpen, onClose, theme = "dark" }: CurrentAppModalProps) {
  const [projects, setProjects] = useState<any[]>([])
  const [selectedId, setSelectedId] = useState<string>("")
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const copyTimerRef = useRef<any>(null)

  // Escape key handler: closes ONLY this popup and stops propagation
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown, true)
    return () => window.removeEventListener("keydown", handleKeyDown, true)
  }, [isOpen, onClose])

  // Fresh read from localStorage whenever dialog opens
  useEffect(() => {
    if (!isOpen) return
    let projs: any[] = []
    try {
      const raw = typeof window !== "undefined" ? getActiveLocalItem("projects") : null
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) projs = parsed
      }
    } catch {}
    setProjects(projs)

    if (projs.length > 0) {
      const lastId = typeof window !== "undefined" ? getActiveLocalItem("journal-last-record") : null
      let target = lastId ? projs.find((p) => p.id === lastId) : null
      if (!target) {
        // Sort by newest Last Request Date (currentRequestDate)
        const sorted = [...projs].sort((a, b) => {
          return parseRequestDateMs(b.currentRequestDate) - parseRequestDateMs(a.currentRequestDate)
        })
        target = sorted[0] || projs[0]
      }
      setSelectedId(target?.id || projs[0]?.id || "")
    } else {
      setSelectedId("")
    }
  }, [isOpen])

  // Cleanup copy timer on unmount
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  if (!isOpen) return null

  const root =
    (typeof document !== "undefined" &&
      (document.querySelector(".journal-root") as HTMLElement | null)) ||
    (typeof document !== "undefined" ? document.body : null)

  if (!root) return null

  const selectedProject = projects.find((p) => p.id === selectedId) || projects[0]

  const handleCopy = (text: string, fieldKey: string) => {
    if (!text || text === "—") return
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {})
      } else {
        const ta = document.createElement("textarea")
        ta.value = text
        ta.style.position = "fixed"
        ta.style.opacity = "0"
        document.body.appendChild(ta)
        ta.select()
        document.execCommand("copy")
        document.body.removeChild(ta)
      }
    } catch {}
    setCopiedField(fieldKey)
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    copyTimerRef.current = setTimeout(() => {
      setCopiedField(null)
    }, 1600)
  }

  // Format fields for selected project
  const platformsStr = Array.isArray(selectedProject?.platforms)
    ? selectedProject.platforms.filter(Boolean).join(", ")
    : (selectedProject?.platforms || "")
  const aiAgentsStr = Array.isArray(selectedProject?.aiAgents)
    ? selectedProject.aiAgents.filter(Boolean).join(", ")
    : (selectedProject?.aiAgents || "")
  const keepStr = Array.isArray(selectedProject?.googleKeepAccounts)
    ? selectedProject.googleKeepAccounts.filter(Boolean).join(", ")
    : (selectedProject?.googleKeepAccounts || "")
  const accountsStr = Array.isArray(selectedProject?.userNames)
    ? selectedProject.userNames.filter(Boolean).join(", ")
    : (selectedProject?.userNames || "")
  const cloudStr = Array.isArray(selectedProject?.cloudServices)
    ? selectedProject.cloudServices.filter(Boolean).join("; ")
    : (selectedProject?.cloudServices || "")

  const formattedDate = selectedProject?.currentRequestDate
    ? (formatDate(selectedProject.currentRequestDate) || selectedProject.currentRequestDate)
    : ""

  const localHostVal = selectedProject?.localHost || ""
  const localHostLink = toLocalHostHref(localHostVal)

  const publishedVal = selectedProject?.publishedUrl || ""
  const publishedLink = toPublishedHref(publishedVal)

  const previewDirVal = selectedProject?.previewUrl || ""

  return createPortal(
    <div
      className="ag-tracker-modal-dialog-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Current App"
      style={{ zIndex: 100060 }}
    >
      <div
        className={`ag-tracker-modal-dialog ag-current-app-dialog journal-theme-${theme}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(92vw, 760px)",
          maxHeight: "85vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* HEADER */}
        <div className="ag-tracker-modal-dialog-header">
          <div className="flex items-center gap-2">
            <AppWindow className="h-5 w-5 text-sky-400" />
            <h3 className="text-base font-bold text-white tracking-wide">
              Current App
            </h3>
          </div>

          <div className="flex items-center gap-3">
            {projects.length > 0 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="ag-switch-app-select"
                  className="text-xs text-slate-300 font-medium whitespace-nowrap"
                >
                  Switch app:
                </label>
                <select
                  id="ag-switch-app-select"
                  className="ag-tracker-select"
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  style={{
                    fontSize: "0.8rem",
                    padding: "0.2rem 0.5rem",
                    maxWidth: "240px",
                    height: "26px",
                  }}
                  title="Switch viewed app (view-only)"
                >
                  {projects.map((p, idx) => (
                    <option key={p.id || idx} value={p.id}>
                      {p.appName || `App #${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              className="ag-tracker-btn ag-tracker-btn-icon"
              onClick={onClose}
              title="Close (Esc)"
              style={{ height: "26px", width: "26px" }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="ag-current-app-body">
          {projects.length === 0 ? (
            <div style={{ padding: "3rem 1.5rem", textAlign: "center", color: "#94a3b8", fontSize: "1rem" }}>
              No apps in the Journal yet.
            </div>
          ) : (
            <div className="ag-current-app-card">
              <div className="ag-current-app-grid">
                {/* LEFT COLUMN */}
                <div>
                  {/* Title */}
                  <div className="ag-current-app-row ag-current-app-row-header">
                    <h2
                      className="text-xl font-bold text-white truncate"
                      title={selectedProject?.appName || "Untitled App"}
                      style={{ fontSize: "1.25rem", margin: 0 }}
                    >
                      {selectedProject?.appName || "Untitled App"}
                    </h2>
                  </div>

                  {/* Platforms */}
                  <div className="ag-current-app-row">
                    <div className="flex items-baseline gap-1.5 min-w-0" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#3b82f6" }} className="font-semibold flex-shrink-0">
                        Platforms:
                      </span>
                      <span className="text-slate-100 break-words">
                        {platformsStr || "—"}
                      </span>
                    </div>
                  </div>

                  {/* AI Agents */}
                  <div className="ag-current-app-row">
                    <div className="flex items-baseline gap-1.5 min-w-0" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#3b82f6" }} className="font-semibold flex-shrink-0">
                        AI Agents:
                      </span>
                      <span className="text-slate-100 break-words">
                        {aiAgentsStr || "—"}
                      </span>
                    </div>
                  </div>

                  {/* Google Keep */}
                  <div className="ag-current-app-row">
                    <div className="flex items-baseline gap-1.5 min-w-0" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#eab308" }} className="font-semibold flex-shrink-0">
                        Google Keep:
                      </span>
                      <span className="text-slate-100 break-words">
                        {keepStr || "—"}
                      </span>
                    </div>
                  </div>

                  {/* Google Account */}
                  <div className="ag-current-app-row" style={{ borderBottom: "none" }}>
                    <div className="flex items-baseline gap-1.5 min-w-0" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#c084fc" }} className="font-semibold flex-shrink-0">
                        Google Account:
                      </span>
                      <span className="text-slate-100 break-words">
                        {accountsStr || "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN */}
                <div>
                  {/* Last Request Date */}
                  <div className="ag-current-app-row ag-current-app-row-header">
                    <div className="flex items-baseline gap-1.5 min-w-0" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#eab308" }} className="font-semibold flex-shrink-0">
                        Last Request Date:
                      </span>
                      <span className="text-slate-100 truncate">
                        {formattedDate || "—"}
                      </span>
                    </div>
                  </div>

                  {/* Project Dir */}
                  <div className="ag-current-app-row">
                    <div className="flex items-baseline gap-1.5 min-w-0 flex-1" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#f97316" }} className="font-semibold flex-shrink-0">
                        Project Dir:
                      </span>
                      <span className="text-slate-100 break-all">
                        {previewDirVal || "—"}
                      </span>
                    </div>
                    {previewDirVal ? (
                      <button
                        type="button"
                        onClick={() => handleCopy(previewDirVal, "dir")}
                        className="ag-current-app-copy-btn flex-shrink-0"
                        title="Copy Project Dir"
                        aria-label="Copy Project Dir"
                      >
                        {copiedField === "dir" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-xs text-emerald-400 font-medium">Copied</span>
                          </>
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : null}
                  </div>

                  {/* Local Host */}
                  <div className="ag-current-app-row">
                    <div className="flex items-baseline gap-1.5 min-w-0 flex-1" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#2dd4bf" }} className="font-semibold flex-shrink-0">
                        Local Host:
                      </span>
                      {localHostLink ? (
                        <a
                          href={localHostLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-100 hover:underline hover:text-teal-300 break-all inline-flex items-center gap-1 group"
                          title={`Open ${localHostLink} in new tab`}
                        >
                          <span>{localHostVal}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-teal-400/80 group-hover:text-teal-300 flex-shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-100 break-all">
                          {localHostVal || "—"}
                        </span>
                      )}
                    </div>
                    {localHostVal ? (
                      <button
                        type="button"
                        onClick={() => handleCopy(localHostVal, "localhost")}
                        className="ag-current-app-copy-btn flex-shrink-0"
                        title="Copy Local Host"
                        aria-label="Copy Local Host"
                      >
                        {copiedField === "localhost" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-xs text-emerald-400 font-medium">Copied</span>
                          </>
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : null}
                  </div>

                  {/* Published URL */}
                  <div className="ag-current-app-row">
                    <div className="flex items-baseline gap-1.5 min-w-0 flex-1" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#f87171" }} className="font-semibold flex-shrink-0">
                        Published URL:
                      </span>
                      {publishedLink ? (
                        <a
                          href={publishedLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-100 hover:underline hover:text-rose-300 break-all inline-flex items-center gap-1 group"
                          title={`Open ${publishedLink} in new tab`}
                        >
                          <span>{publishedVal}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-rose-400/80 group-hover:text-rose-300 flex-shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-100 break-all">
                          {publishedVal || "—"}
                        </span>
                      )}
                    </div>
                    {publishedVal ? (
                      <button
                        type="button"
                        onClick={() => handleCopy(publishedVal, "published")}
                        className="ag-current-app-copy-btn flex-shrink-0"
                        title="Copy Published URL"
                        aria-label="Copy Published URL"
                      >
                        {copiedField === "published" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-xs text-emerald-400 font-medium">Copied</span>
                          </>
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : null}
                  </div>

                  {/* Cloud Services */}
                  <div className="ag-current-app-row" style={{ borderBottom: "none" }}>
                    <div className="flex items-baseline gap-1.5 min-w-0" style={{ fontSize: "16px" }}>
                      <span style={{ color: "#3b82f6" }} className="font-semibold flex-shrink-0">
                        Cloud Services:
                      </span>
                      <span className="text-slate-100 break-words">
                        {cloudStr || "—"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0.75rem 1.25rem",
            borderTop: "1px solid rgba(255, 255, 255, 0.1)",
            backgroundColor: "rgba(15, 23, 42, 0.8)",
            fontSize: "0.75rem",
            color: "#94a3b8",
          }}
        >
          <span>Pulled live from your Dev Journal records.</span>
          <button
            type="button"
            className="ag-tracker-btn"
            onClick={onClose}
            style={{ fontSize: "0.75rem", padding: "0.2rem 0.6rem" }}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    root
  )
}

// ============================================================
// DATA MENU POPOVER
// ============================================================
interface DataMenuPopoverProps {
  isOpen: boolean
  onClose: () => void
  pos: { top: number; right: number } | null
  onPrintPdf: () => void
  onExportJson: () => void
  onImportJson: () => void
  onStartNewCycle: () => void
  onOpenHistory: () => void
}

function DataMenuPopover({
  isOpen,
  onClose,
  pos,
  onPrintPdf,
  onExportJson,
  onImportJson,
  onStartNewCycle,
  onOpenHistory,
}: DataMenuPopoverProps) {
  const popRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener("mousedown", onMouseDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen || !pos) return null

  const root =
    (typeof document !== "undefined" && (document.querySelector(".journal-root") as HTMLElement | null)) ||
    (typeof document !== "undefined" ? document.body : null)
  if (!root) return null

  const safeTop = Math.min(pos.top, window.innerHeight - 250)
  const safeRight = Math.max(8, pos.right)

  return createPortal(
    <div
      style={{ position: "fixed", inset: 0, zIndex: 100004 }}
      onClick={onClose}
    >
      <div
        ref={popRef}
        className="ag-data-popover"
        style={{
          position: "fixed",
          top: `${safeTop}px`,
          right: `${safeRight}px`,
          zIndex: 100005,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="ag-data-menu-item"
          onClick={() => {
            onClose()
            onPrintPdf()
          }}
        >
          <Printer className="h-4 w-4 text-slate-300" />
          <span>Print / PDF</span>
        </button>

        <button
          type="button"
          className="ag-data-menu-item"
          onClick={() => {
            onClose()
            onExportJson()
          }}
        >
          <Download className="h-4 w-4 text-slate-300" />
          <span>Export backup (JSON)</span>
        </button>

        <button
          type="button"
          className="ag-data-menu-item"
          onClick={() => {
            onClose()
            onImportJson()
          }}
        >
          <Upload className="h-4 w-4 text-slate-300" />
          <span>Import backup (JSON)</span>
        </button>

        <div className="ag-data-menu-divider" />
        <div className="ag-data-menu-section-label">Advanced</div>

        <button
          type="button"
          className="ag-data-menu-item"
          onClick={() => {
            onClose()
            onStartNewCycle()
          }}
        >
          <RotateCcw className="h-4 w-4 text-sky-400" />
          <span>New Cycle…</span>
        </button>

        <button
          type="button"
          className="ag-data-menu-item"
          onClick={() => {
            onClose()
            onOpenHistory()
          }}
        >
          <History className="h-4 w-4 text-purple-400" />
          <span>History…</span>
        </button>
      </div>
    </div>,
    root
  )
}

// ============================================================
// DAY DETAILS MODAL / SHEET
// ============================================================
interface DayDetailsModalProps {
  isOpen: boolean
  onClose: () => void
  currentTracker: AccountTracker
  totalTrackers: number
  journalAppNames: string[]
  onUpdateAppName: (name: string) => void
  onDayChange: (dateStr: string) => void
  onDeleteCurrentDay: (e: React.MouseEvent) => void
  onOpenManageDays: () => void
  theme: string
}

function DayDetailsModal({
  isOpen,
  onClose,
  currentTracker,
  totalTrackers,
  journalAppNames,
  onUpdateAppName,
  onDayChange,
  onDeleteCurrentDay,
  onOpenManageDays,
  theme,
}: DayDetailsModalProps) {
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const root =
    (typeof document !== "undefined" && (document.querySelector(".journal-root") as HTMLElement | null)) ||
    (typeof document !== "undefined" ? document.body : null)
  if (!root) return null

  return createPortal(
    <div
      className="ag-tracker-modal-dialog-overlay"
      onClick={onClose}
      style={{ zIndex: 100003 }}
    >
      <div
        ref={modalRef}
        className={`ag-day-details-modal journal-theme-${theme}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Day details"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: 0, color: "#ffffff", display: "flex", alignItems: "center", gap: "6px" }}>
            <Calendar className="h-4 w-4 text-sky-400" />
            <span>Day Details</span>
          </h3>
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-icon"
            onClick={onClose}
            style={{ width: "32px", height: "32px" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "#9ca3af" }}>
            App Name
          </label>
          <input
            className="ag-tracker-input"
            style={{ fontSize: "16px", padding: "0.5rem 0.65rem", minHeight: "44px" }}
            placeholder="App name..."
            value={currentTracker.appName || ""}
            onChange={(e) => onUpdateAppName(e.target.value)}
          />

          {journalAppNames.length > 0 && (
            <>
              <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "#9ca3af", marginTop: "4px" }}>
                Choose from Journal Apps
              </label>
              <select
                className="ag-tracker-select"
                style={{ fontSize: "16px", padding: "0.5rem 0.65rem", minHeight: "44px" }}
                value={journalAppNames.includes(currentTracker.appName) ? currentTracker.appName : ""}
                onChange={(e) => {
                  if (e.target.value) onUpdateAppName(e.target.value)
                }}
              >
                <option value="">(None)</option>
                {journalAppNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </>
          )}

          <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "#9ca3af", marginTop: "4px" }}>
            Tracker Date
          </label>
          <input
            type="date"
            className="ag-tracker-input"
            style={{ fontSize: "16px", padding: "0.5rem 0.65rem", minHeight: "44px" }}
            value={currentTracker.day || ""}
            onChange={(e) => onDayChange(e.target.value)}
          />

          <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}>
            <button
              type="button"
              className="ag-tracker-btn ag-tracker-btn-danger"
              style={{ minHeight: "44px", fontSize: "0.875rem", justifyContent: "center" }}
              onClick={(e) => {
                onDeleteCurrentDay(e)
                onClose()
              }}
              title="Delete this day"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete this day</span>
            </button>

            <div className="ag-data-menu-divider" />

            <button
              type="button"
              className="ag-tracker-btn"
              style={{ minHeight: "44px", fontSize: "0.875rem", justifyContent: "center" }}
              onClick={() => {
                onClose()
                onOpenManageDays()
              }}
            >
              <Calendar className="h-4 w-4 text-sky-400" />
              <span>Manage days…</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    root
  )
}

// ============================================================
// MANAGE DAYS MODAL
// ============================================================
interface ManageDaysModalProps {
  isOpen: boolean
  onClose: () => void
  trackers: AccountTracker[]
  activeTrackerId: string
  onDeleteDays: (idsToDelete: string[]) => void
  theme: string
}

function ManageDaysModal({
  isOpen,
  onClose,
  trackers,
  activeTrackerId,
  onDeleteDays,
  theme,
}: ManageDaysModalProps) {
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!isOpen) return
    setSelectedIds({})
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const root =
    (typeof document !== "undefined" && (document.querySelector(".journal-root") as HTMLElement | null)) ||
    (typeof document !== "undefined" ? document.body : null)
  if (!root) return null

  // Sort newest first
  const sorted = [...trackers].sort((a, b) => (b.day || "").localeCompare(a.day || ""))

  const handleSelectAllExceptNewest7 = () => {
    const next: Record<string, boolean> = {}
    sorted.slice(7).forEach((t) => {
      next[t.id] = true
    })
    setSelectedIds(next)
  }

  const selectedCount = Object.keys(selectedIds).filter((id) => selectedIds[id]).length

  const handleDelete = () => {
    if (selectedCount === 0) return

    const confirmMsg =
      selectedCount >= trackers.length
        ? `Delete all ${selectedCount} day${selectedCount > 1 ? "s" : ""}? A fresh blank day will be created. This cannot be undone.`
        : `Delete ${selectedCount} selected day${selectedCount > 1 ? "s" : ""}? This cannot be undone.`
    if (!window.confirm(confirmMsg)) return

    // Active day second confirm (when keeping other days)
    if (selectedCount < trackers.length && selectedIds[activeTrackerId]) {
      const activeTracker = trackers.find((t) => t.id === activeTrackerId)
      const dayLabel = activeTracker?.day ? formatDisplayDateOnly(activeTracker.day) : "Active Day"
      if (
        !window.confirm(
          `The currently active day (${dayLabel}) is included in the deletion. Are you sure you want to delete it as well?`
        )
      ) {
        return
      }
    }

    const idsToDelete = Object.keys(selectedIds).filter((id) => selectedIds[id])
    onDeleteDays(idsToDelete)
    onClose()
  }

  return createPortal(
    <div
      className="ag-tracker-modal-dialog-overlay"
      onClick={onClose}
      style={{ zIndex: 100004 }}
    >
      <div
        className={`ag-manage-days-modal journal-theme-${theme}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Manage days"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: 0, color: "#ffffff", display: "flex", alignItems: "center", gap: "6px" }}>
            <Calendar className="h-4 w-4 text-sky-400" />
            <span>Manage Days</span>
          </h3>
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-icon"
            onClick={onClose}
            style={{ width: "32px", height: "32px" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <button
            type="button"
            className="ag-tracker-btn"
            style={{ fontSize: "0.8125rem", padding: "0.4rem 0.75rem", minHeight: "36px" }}
            onClick={handleSelectAllExceptNewest7}
          >
            Select all except the newest 7
          </button>
        </div>

        {/* Scrollable list of days */}
        <div
          style={{
            maxHeight: "340px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            borderRadius: "6px",
            padding: "8px",
            background: "rgba(0, 0, 0, 0.2)",
          }}
        >
          {sorted.map((t) => {
            const isChecked = Boolean(selectedIds[t.id])
            const isActive = t.id === activeTrackerId
            const dayFormatted = t.day ? formatDisplayDateOnly(t.day) : "No Date"

            return (
              <label
                key={t.id}
                className="ag-manage-day-item"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px",
                  borderRadius: "4px",
                  background: isChecked ? "rgba(239, 68, 68, 0.1)" : "rgba(255, 255, 255, 0.03)",
                  border: isChecked ? "1px solid rgba(239, 68, 68, 0.3)" : "1px solid rgba(255, 255, 255, 0.05)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setSelectedIds((prev) => ({
                      ...prev,
                      [t.id]: checked,
                    }))
                  }}
                  style={{ width: "18px", height: "18px", cursor: "pointer" }}
                />
                <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>{dayFormatted}</span>
                {t.appName && <span style={{ color: "#9ca3af", fontSize: "0.875rem" }}> – {t.appName}</span>}
                {isActive && (
                  <span
                    style={{
                      marginLeft: "auto",
                      fontSize: "0.6875rem",
                      padding: "1px 6px",
                      borderRadius: "9999px",
                      background: "rgba(59, 130, 246, 0.2)",
                      color: "#60a5fa",
                      fontWeight: 600,
                    }}
                  >
                    Active
                  </span>
                )}
              </label>
            )
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "4px" }}>
          <button
            type="button"
            className="ag-tracker-btn"
            style={{ minHeight: "44px", flex: 1, fontSize: "0.875rem" }}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ag-tracker-btn ag-tracker-btn-danger"
            style={{ minHeight: "44px", flex: 1, fontSize: "0.875rem" }}
            disabled={selectedCount === 0}
            onClick={handleDelete}
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete selected ({selectedCount})</span>
          </button>
        </div>
      </div>
    </div>,
    root
  )
}

// ============================================================
// MAIN COMPONENT
// ============================================================
// ============================================================================
// CUSTOM DAY DROPDOWN WITH PER-DAY DELETE ICON + DELETE ALL DATES
// ============================================================================
interface AgDayOption {
  id: string
  origIdx: number
  label: string
}

function AgDayPickerDropdown({
  options,
  activeIndex,
  onSelectDay,
  onDeleteDay,
  onDeleteAllDays,
  isMobile = false,
}: {
  options: AgDayOption[]
  activeIndex: number
  onSelectDay: (idx: number) => void
  onDeleteDay: (idx: number, e: React.MouseEvent) => void
  onDeleteAllDays: () => void
  isMobile?: boolean
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [geom, setGeom] = useState({ top: 0, left: 8, width: 280, maxHeight: 320 })

  const activeOpt = options.find((o) => o.origIdx === activeIndex) || options[0]

  useEffect(() => {
    if (!open) return
    const computePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const vw = window.innerWidth
      const vh = window.innerHeight
      const margin = 8
      const width = Math.min(Math.max(rect.width, 260), vw - margin * 2)
      const left = Math.max(margin, Math.min(rect.left, vw - width - margin))
      const spaceBelow = vh - rect.bottom - margin
      const maxHeight = Math.min(Math.floor(vh * 0.65), Math.max(180, spaceBelow - 6))
      const top = Math.min(vh - maxHeight - margin, rect.bottom + 4)
      setGeom({ top: Math.round(top), left: Math.round(left), width: Math.round(width), maxHeight: Math.round(maxHeight) })
    }
    computePos()
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("resize", computePos)
    window.addEventListener("scroll", computePos, true)
    document.addEventListener("mousedown", handleOutside)
    document.addEventListener("keydown", handleKey)
    return () => {
      window.removeEventListener("resize", computePos)
      window.removeEventListener("scroll", computePos, true)
      document.removeEventListener("mousedown", handleOutside)
      document.removeEventListener("keydown", handleKey)
    }
  }, [open])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Select tracker day"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="ag-tracker-select"
        style={{
          flex: isMobile ? 1 : "1 1 auto",
          minWidth: isMobile ? 0 : "140px",
          height: isMobile ? "36px" : "26px",
          fontSize: isMobile ? "0.875rem" : "0.75rem",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          padding: "0 8px",
          textAlign: "left",
          cursor: "pointer",
          overflow: "hidden",
          backgroundImage: "none",
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>
          {activeOpt?.label || "Select day"}
        </span>
        <ChevronDown
          className="h-3.5 w-3.5 shrink-0"
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }}
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            role="listbox"
            aria-label="Tracker days"
            style={{
              position: "fixed",
              top: `${geom.top}px`,
              left: `${geom.left}px`,
              width: `${geom.width}px`,
              maxHeight: `${geom.maxHeight}px`,
              zIndex: 100200,
              backgroundColor: "#0f172a",
              border: "1px solid rgba(148, 163, 184, 0.35)",
              borderRadius: "8px",
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.65)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <div style={{ overflowY: "auto", overflowX: "hidden", padding: "4px", flex: 1, minHeight: 0 }}>
              {options.map((opt) => {
                const isSelected = opt.origIdx === activeIndex
                return (
                  <div
                    key={opt.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "6px",
                      borderRadius: "6px",
                      backgroundColor: isSelected ? "#2563eb" : "transparent",
                      color: isSelected ? "#ffffff" : "#e2e8f0",
                    }}
                    className={!isSelected ? "hover:bg-white/10" : ""}
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelectDay(opt.origIdx)
                        setOpen(false)
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        textAlign: "left",
                        padding: "7px 8px",
                        fontSize: "0.8rem",
                        fontWeight: isSelected ? 600 : 400,
                        background: "transparent",
                        border: "none",
                        color: "inherit",
                        cursor: "pointer",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={opt.label}
                    >
                      {opt.label}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeleteDay(opt.origIdx, e)
                      }}
                      title={`Delete ${opt.label}`}
                      aria-label={`Delete ${opt.label}`}
                      style={{
                        flexShrink: 0,
                        padding: "6px 8px",
                        background: "transparent",
                        border: "none",
                        color: isSelected ? "#fecaca" : "#f87171",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: "4px",
                      }}
                      className="hover:bg-red-500/25 hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>

            <div
              style={{
                borderTop: "1px solid rgba(148, 163, 184, 0.2)",
                padding: "6px",
                flexShrink: 0,
                backgroundColor: "#0b1120",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onDeleteAllDays()
                }}
                style={{
                  width: "100%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  padding: "6px 8px",
                  borderRadius: "6px",
                  border: "1px solid rgba(239, 68, 68, 0.45)",
                  backgroundColor: "rgba(239, 68, 68, 0.14)",
                  color: "#fca5a5",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
                className="hover:bg-red-600/30 hover:text-white"
                title="Delete all dates in the AG Tracker"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete all dates ({options.length})</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

function AgAccountTrackerModalInner({
  isOpen,
  onClose,
  theme: propTheme,
}: AgAccountTrackerModalProps) {
  const { user, isLocked } = useAuth()
  const userMetadataRoster = useMemo<string[]>(() => {
    const raw = user?.user_metadata?.slh_ag_account_roster
    if (!Array.isArray(raw)) return []
    const cleaned = Array.from(
      new Set(raw.map((x: any) => (typeof x === "string" ? x.trim() : "")).filter(Boolean))
    )
    return isGenericPlaceholderRoster(cleaned) ? [] : cleaned
  }, [user?.user_metadata?.slh_ag_account_roster])

  const resolveActiveRoster = useCallback(
    (trackers?: AccountTracker[], preferredTracker?: AccountTracker | null): string[] => {
      const fromPreferred = extractNonGenericLabels(preferredTracker)
      if (fromPreferred.length > 0) return fromPreferred
      if (Array.isArray(trackers)) {
        for (let i = trackers.length - 1; i >= 0; i--) {
          const fromAny = extractNonGenericLabels(trackers[i])
          if (fromAny.length > 0) return fromAny
        }
      }
      const fromLocal = readLocalSavedRoster()
      if (fromLocal.length > 0) return fromLocal
      if (userMetadataRoster.length > 0) return userMetadataRoster
      return [...DEFAULT_ROW_LABELS]
    },
    [userMetadataRoster]
  )

  const rosterSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSyncedRosterRef = useRef<string>("")
  const loadedUserIdRef = useRef<string | null>(getActiveStorageUserId())
  const fetchedFreshMetaForRef = useRef<string | null>(null)

  const [theme, setTheme] = useState<string>(() => {
    if (propTheme) return propTheme
    try {
      const raw = getActiveLocalItem("journal-settings")
      if (raw) return JSON.parse(raw).theme || "dark"
    } catch {}
    return "dark"
  })

  useEffect(() => {
    if (propTheme) setTheme(propTheme)
  }, [propTheme])

  const [data, setData] = useState<AgTrackerStorageData>(getInitialData)
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving">("saved")
  const [manageOptionsOpen, setManageOptionsOpen] = useState(false)
  const [agentsModalOpen, setAgentsModalOpen] = useState(false)
  const [agentsScope, setAgentsScope] = useState<"going_forward" | "this_day">("going_forward")
  const [bulkAddAgentChoice, setBulkAddAgentChoice] = useState("Gemini")
  const [bulkAddAgentCustom, setBulkAddAgentCustom] = useState("")
  const [reportsOpen, setReportsOpen] = useState(false)
  const [quickLogOpen, setQuickLogOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const router = useRouter()
  const [paidServicesOpen, setPaidServicesOpen] = useState(false)
  const [currentAppOpen, setCurrentAppOpen] = useState(false)
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>(loadExpandedRows)

  const [dataMenuOpen, setDataMenuOpen] = useState(false)
  const [dataMenuPos, setDataMenuPos] = useState<{ top: number; right: number } | null>(null)
  const [dayDetailsOpen, setDayDetailsOpen] = useState(false)
  const [detailsPos, setDetailsPos] = useState<{ top: number; left: number } | null>(null)
  const [manageDaysOpen, setManageDaysOpen] = useState(false)

  const dataBtnRef = useRef<HTMLButtonElement>(null)
  const mobileDataBtnRef = useRef<HTMLButtonElement>(null)
  const detailsBtnRef = useRef<HTMLButtonElement>(null)

  const [notesExpanded, setNotesExpanded] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return getActiveLocalItem(NOTES_EXPANDED_KEY) === "true"
    }
    return false
  })

  const [dayFilter, setDayFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return getActiveLocalItem(DAY_FILTER_KEY) || "all"
    }
    return "all"
  })

  const [sortMode, setSortMode] = useState<string>(() => {
    if (typeof window !== "undefined") return getActiveLocalItem(SORT_MODE_KEY) || "manual"
    return "manual"
  })

  // Cloud sync, optimistic concurrency, offline queue, one-time merge, bulk agents & status notes state
  const [cloudSyncState, setCloudSyncState] = useState<"synced" | "syncing" | "offline" | "error">("synced")
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string>("")
  const [queuedCount, setQueuedCount] = useState<number>(0)
  const [cloudMissingTable, setCloudMissingTable] = useState<boolean>(false)
  const [conflicts, setConflicts] = useState<AgConflictItem[]>([])
  const [mergeCandidates, setMergeCandidates] = useState<AgMergeCandidate[]>([])
  const [mergeModalOpen, setMergeModalOpen] = useState<boolean>(false)
  const [backupOlderThan30Days, setBackupOlderThan30Days] = useState<boolean>(false)
  const baseUpdatedAtRef = useRef<Record<string, string>>({})
  const prevAccountIdsRef = useRef<Set<string>>(new Set())
  const remoteAccountsRef = useRef<AgCloudAccountRow[]>([])

  // Status note search, filters & inline editor
  const [noteSearchQuery, setNoteSearchQuery] = useState<string>("")
  const [hasNoteFilter, setHasNoteFilter] = useState<boolean>(false)
  const [reasonFilter, setReasonFilter] = useState<string>("")
  const [editingNoteRowId, setEditingNoteRowId] = useState<string | null>(null)
  const [expandedNoteRowIds, setExpandedNoteRowIds] = useState<Set<string>>(new Set())
  const [expandedAccountNoteKeys, setExpandedAccountNoteKeys] = useState<Set<string>>(new Set())
  const [accountNoteEditor, setAccountNoteEditor] = useState<{
    rIdx: number
    rowKey: string
    accountLabel: string
    initialNote: string
    noteUpdatedAt?: string
    anchorRect: { top: number; bottom: number; left: number; right: number }
  } | null>(null)

  const handleSaveAccountNote = useCallback(
    (rIdx: number, nextNote: string) => {
      const clamped = clampAccountNote(nextNote)
      const nowIso = new Date().toISOString()
      updateData((prev) => {
        const idx = Math.min(Math.max(0, prev.activeTrackerIndex || 0), prev.trackers.length - 1)
        const tr = prev.trackers[idx]
        if (!tr || !tr.rows[rIdx]) return prev
        const nextRows = tr.rows.map((r, i) =>
          i === rIdx
            ? {
                ...r,
                note: clamped,
                noteUpdatedAt: clamped.trim() ? nowIso : undefined,
                updatedAt: nowIso,
              }
            : r
        )
        const nextTrackers = prev.trackers.map((t, ti) => (ti === idx ? { ...t, rows: nextRows } : t))
        return { ...prev, trackers: nextTrackers }
      })
    },
    []
  )

  const openAccountNoteEditor = useCallback(
    (rIdx: number, rowKey: string, row: TrackerRow, el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      setStatusMenu(null)
      setMoreMenuOpen(false)
      setAccountNoteEditor({
        rIdx,
        rowKey,
        accountLabel: row.label,
        initialNote: row.note || "",
        noteUpdatedAt: row.noteUpdatedAt,
        anchorRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        },
      })
    },
    []
  )

  // Bulk agents undo & previous state snapshot (session-scoped)
  const [previousAgentsByRowId, setPreviousAgentsByRowId] = useState<Record<string, string[]> | null>(null)
  const [lastBulkUndoRows, setLastBulkUndoRows] = useState<TrackerRow[] | null>(null)

  const envBadgeInfo = useMemo(() => {
    const host = typeof window !== "undefined" ? window.location.hostname : "localhost"
    return getEnvironmentBadgeInfo(host, process.env.NEXT_PUBLIC_SUPABASE_URL)
  }, [])

  const [customAgents, setCustomAgents] = useState<string[]>(loadCustomAgents)
  const [nowTick, setNowTick] = useState(Date.now())
  const [highlightRowKey, setHighlightRowKey] = useState<string | null>(null)
  const [statusMenu, setStatusMenu] = useState<{
    rIdx: number
    agentName: string
    currentStatus: string
    pos: { top: number; left: number }
  } | null>(null)

  const [quickLogAccount, setQuickLogAccount] = useState("")
  const [quickLogResetChoice, setQuickLogResetChoice] = useState("default")
  const [quickLogCustomHours, setQuickLogCustomHours] = useState(24)
  const [toast, setToast] = useState<{ message: string; account: string } | null>(null)

  const [newOptionInput, setNewOptionInput] = useState("")
  const [fullScreenNotes, setFullScreenNotes] = useState<FullScreenNotesState | null>(null)
  const [dateEditPopover, setDateEditPopover] = useState<{
    rIdx: number
    agentName: string
    field: "usedOn" | "nextAvailable"
    initialVal: string
    pos: { top: number; left: number }
  } | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const notesTextareaRef = useRef<HTMLTextAreaElement>(null)
  const mobileCardsRef = useRef<HTMLDivElement>(null)
  const pcTableWrapRef = useRef<HTMLDivElement>(null)

  // Status Mode: full-screen portal on phone (< 768px), inline inside tracker window on desktop (>= 768px)
  const [statusModeOpen, setStatusModeOpen] = useState<boolean>(false)
  const [isPhoneViewport, setIsPhoneViewport] = useState<boolean>(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false)
  const [statusModeHelpOpen, setStatusModeHelpOpen] = useState<boolean>(false)
  const [statusDateMenuOpen, setStatusDateMenuOpen] = useState<{ top: number; left: number } | null>(null)
  const [statusDateSearch, setStatusDateSearch] = useState<string>("")
  const [trackerAppFilter, setTrackerAppFilter] = useState<string>("ALL")
  const [trackerDialog, setTrackerDialog] = useState<{
    mode: "new" | "edit"
    day: string
    appName: string
    appTags: string[]
  } | null>(null)
  const [manageAppNamesOpen, setManageAppNamesOpen] = useState<boolean>(false)
  const [newCustomAppName, setNewCustomAppName] = useState<string>("")
  const [renameAppTarget, setRenameAppTarget] = useState<{ oldName: string; draft: string } | null>(null)
  const [toolbarCustomizeOpen, setToolbarCustomizeOpen] = useState<boolean>(false)
  const [toolbarConfig, setToolbarConfig] = useState<{
    selector: boolean
    status: boolean
    newBtn: boolean
    editBtn: boolean
    deleteBtn: boolean
    syncBtn: boolean
    filter: boolean
    sort: boolean
    usedToday: boolean
  }>(() => {
    const defaults = {
      selector: true,
      status: true,
      newBtn: true,
      editBtn: true,
      deleteBtn: true,
      syncBtn: true,
      filter: true,
      sort: true,
      usedToday: true,
    }
    if (typeof window === "undefined") return defaults
    try {
      const raw = window.localStorage.getItem("slh_ag_toolbar_config_v1")
      return raw ? { ...defaults, ...JSON.parse(raw) } : defaults
    } catch {
      return defaults
    }
  })

  const updateToolbarConfig = useCallback((patch: Partial<typeof toolbarConfig>) => {
    setToolbarConfig((prev) => {
      const next = { ...prev, ...patch }
      try {
        window.localStorage.setItem("slh_ag_toolbar_config_v1", JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  // Auto-built SLH apps & sub-apps list + user custom app names
  const slhAppNameCatalog = useMemo(() => {
    const { apps } = buildAllSlhAppsForJournal()
    const names: string[] = []
    for (const a of apps) {
      names.push(a.name)
      for (const s of a.subApps) {
        names.push(`${a.name} › ${s.name}`)
      }
    }
    return names
  }, [])

  const customAppNames = useMemo(
    () => (Array.isArray(data.options?.customAppNames) ? data.options.customAppNames : []),
    [data.options?.customAppNames]
  )

  const allTrackerAppNames = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const n of [...customAppNames, ...slhAppNameCatalog]) {
      const clean = String(n || "").trim()
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase())
        out.push(clean)
      }
    }
    return out
  }, [customAppNames, slhAppNameCatalog])

  const getTrackerTags = (tr: AccountTracker): string[] => {
    const list: string[] = []
    const seen = new Set<string>()
    for (const t of [...(Array.isArray(tr.appTags) ? tr.appTags : []), tr.appName || ""]) {
      const clean = String(t || "").trim()
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase())
        list.push(clean)
      }
    }
    return list
  }

  const [statusModeSelectedAgents, setStatusModeSelectedAgents] = useState<string[] | null>(null)
  const statusModeHistoryPushedRef = useRef<boolean>(false)
  const savedScrollRef = useRef<{ winY: number; mobileY: number; pcY: number }>({ winY: 0, mobileY: 0, pcY: 0 })

  useEffect(() => {
    const checkViewport = () => {
      if (typeof window !== "undefined") {
        setIsPhoneViewport(window.innerWidth < 768)
      }
    }
    checkViewport()
    window.addEventListener("resize", checkViewport)
    return () => window.removeEventListener("resize", checkViewport)
  }, [])

  useEffect(() => {
    try {
      if (window.localStorage.getItem("slh_ag_status_mode_open_v1") === "1") {
        setStatusModeOpen(true)
        if (window.innerWidth < 768) {
          try {
            window.history.pushState({ ...(window.history.state || {}), agStatusMode: true }, "")
            statusModeHistoryPushedRef.current = true
          } catch {}
        }
      }
      const raw = window.localStorage.getItem("slh_ag_status_mode_agents_v1")
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((x) => typeof x === "string")) {
          setStatusModeSelectedAgents(parsed)
        }
      }
    } catch {}
  }, [])

  const handleAddAccountRow = () => {
    const rawName = typeof window !== "undefined" ? window.prompt("New account name:") : ""
    if (rawName === null) return
    let addedLabel = ""
    updateCurrentTracker((tr) => {
      const label = rawName.trim() || `Account ${(tr.rows?.length || 0) + 1}`
      addedLabel = label
      const nowIso = new Date().toISOString()
      const existingAgents = new Set<string>()
      for (const r of tr.rows || []) {
        for (const ag of getRowAgents(r)) existingAgents.add(ag)
      }
      const seedAgents = existingAgents.size > 0 ? Array.from(existingAgents) : ["Gemini"]
      return {
        ...tr,
        rows: [
          ...tr.rows,
          {
            id: "r-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
            label,
            updatedAt: nowIso,
            lines: seedAgents.map((ag) => ({
              id: "l-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
              googleAccount: label,
              usedOn: "",
              nextAvailable: "",
              status: "",
              notes: "",
              agent: ag,
            })),
          },
        ],
      }
    })
    if (addedLabel) sonnerToast.success(`Added account "${addedLabel}"`)
  }

  const handleDeleteAccountRow = (rIdx: number) => {
    const targetRow = currentTracker?.rows?.[rIdx]
    if (!targetRow) return
    const label = targetRow.label || `Account ${rIdx + 1}`
    const lineCount = targetRow.lines?.length || 0
    const warnMsg =
      lineCount > 0
        ? `Delete account "${label}"?\n\nThis will permanently remove "${label}" and its ${lineCount} agent line${lineCount === 1 ? "" : "s"} (statuses, dates, and notes) from this tracker.`
        : `Delete account "${label}"?\n\nThis will permanently remove "${label}" from this tracker.`
    if (typeof window !== "undefined" && !window.confirm(warnMsg)) return

    const rowKey = targetRow.id || String(rIdx)
    updateCurrentTracker((tr) => ({
      ...tr,
      rows: tr.rows.filter((_, idx) => idx !== rIdx),
    }))
    setExpandedRows((prev) => {
      const next = { ...prev }
      delete next[rowKey]
      saveExpandedRows(next)
      return next
    })
    sonnerToast.success(`Deleted account "${label}"`)
  }

  const toggleStatusModeAgentChip = useCallback((agent: string, allAvailable: string[]) => {
    setStatusModeSelectedAgents((prev) => {
      const activeSet = new Set(
        prev && prev.length > 0
          ? prev.filter((a) => allAvailable.includes(a))
          : allAvailable
      )
      if (activeSet.size === 0) allAvailable.forEach((a) => activeSet.add(a))
      if (activeSet.has(agent)) {
        if (activeSet.size === 1) {
          // Clicking the sole active chip restores all agents
          try { window.localStorage.removeItem("slh_ag_status_mode_agents_v1") } catch {}
          return null
        }
        activeSet.delete(agent)
      } else {
        activeSet.add(agent)
      }
      const next = allAvailable.filter((a) => activeSet.has(a))
      const isAll = next.length === allAvailable.length
      try {
        if (isAll) window.localStorage.removeItem("slh_ag_status_mode_agents_v1")
        else window.localStorage.setItem("slh_ag_status_mode_agents_v1", JSON.stringify(next))
      } catch {}
      return isAll ? null : next
    })
  }, [])

  const handleAddAgentToAllAccounts = (agentName: string) => {
    const trimmed = agentName.trim()
    if (!trimmed) return
    let addedCount = 0
    updateCurrentTracker((tr) => {
      const nextRows = tr.rows.map((row) => {
        const existingAgents = getRowAgents(row)
        if (existingAgents.includes(trimmed)) return row
        addedCount++
        return {
          ...row,
          updatedAt: new Date().toISOString(),
          lines: [
            ...row.lines,
            {
              id: "l-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
              googleAccount: row.label,
              usedOn: "",
              nextAvailable: "",
              status: "",
              notes: "",
              agent: trimmed,
            },
          ],
        }
      })
      return { ...tr, rows: nextRows }
    })
    if (addedCount > 0) {
      sonnerToast.success(`Added ${trimmed} to ${addedCount} account${addedCount === 1 ? "" : "s"}`)
    } else {
      sonnerToast(`${trimmed} is already on all accounts`)
    }
  }

  const exitStatusMode = useCallback((fromPopState = false) => {
    setStatusMenu(null)
    setMoreMenuOpen(false)
    setStatusModeHelpOpen(false)
    setStatusDateMenuOpen(null)
    setStatusModeOpen(false)
    try { window.localStorage.setItem("slh_ag_status_mode_open_v1", "0") } catch {}
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
    if (!fromPopState && statusModeHistoryPushedRef.current && typeof window !== "undefined") {
      statusModeHistoryPushedRef.current = false
      if (window.history.state?.agStatusMode) {
        window.history.back()
      }
    } else if (fromPopState) {
      statusModeHistoryPushedRef.current = false
    }
    requestAnimationFrame(() => {
      if (typeof window !== "undefined") window.scrollTo(0, savedScrollRef.current.winY)
      if (mobileCardsRef.current) mobileCardsRef.current.scrollTop = savedScrollRef.current.mobileY
      if (pcTableWrapRef.current) pcTableWrapRef.current.scrollTop = savedScrollRef.current.pcY
    })
  }, [])

  const enterStatusMode = useCallback(() => {
    setMoreMenuOpen(false)
    const phone = typeof window !== "undefined" && window.innerWidth < 768
    if (typeof window !== "undefined") {
      savedScrollRef.current = {
        winY: window.scrollY || 0,
        mobileY: mobileCardsRef.current?.scrollTop || 0,
        pcY: pcTableWrapRef.current?.scrollTop || 0,
      }
      try {
        window.localStorage.setItem("slh_ag_status_mode_open_v1", "1")
        if (phone) {
          window.history.pushState({ ...(window.history.state || {}), agStatusMode: true }, "")
          statusModeHistoryPushedRef.current = true
        }
      } catch {}
    }
    setStatusModeOpen(true)
    if (phone) {
      try {
        if (typeof document !== "undefined" && !document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {})
        }
      } catch {}
    }
  }, [])

  const toggleStatusMode = useCallback(() => {
    if (statusModeOpen) exitStatusMode(false)
    else enterStatusMode()
  }, [statusModeOpen, enterStatusMode, exitStatusMode])

  // Phone-only scroll lock + floating notes hide + Android Back; Esc works on both phone and desktop
  useEffect(() => {
    if (!statusModeOpen || typeof document === "undefined" || typeof window === "undefined") return
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    if (isPhoneViewport) {
      document.body.style.overflow = "hidden"
      document.documentElement.style.overflow = "hidden"
      document.body.classList.add("ag-status-mode-open")
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // If the status picker popup is open, let its Escape listener close it first
        if (document.querySelector(".ag-status-popup-menu")) return
        if (document.querySelector(".ag-more-menu-backdrop")) {
          e.preventDefault()
          e.stopPropagation()
          setMoreMenuOpen(false)
          return
        }
        if (document.querySelector(".ag-status-mode-help-layer")) {
          e.preventDefault()
          e.stopPropagation()
          setStatusModeHelpOpen(false)
          return
        }
        e.preventDefault()
        e.stopPropagation()
        exitStatusMode(false)
      }
    }
    const onPopState = () => {
      if (statusModeHistoryPushedRef.current) {
        exitStatusMode(true)
      }
    }

    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("popstate", onPopState)
    return () => {
      if (isPhoneViewport) {
        document.body.style.overflow = prevBodyOverflow
        document.documentElement.style.overflow = prevHtmlOverflow
        document.body.classList.remove("ag-status-mode-open")
      }
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("popstate", onPopState)
    }
  }, [statusModeOpen, isPhoneViewport, exitStatusMode])

  // Re-evaluate every 60s & at midnight
  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 60000)
    return () => clearInterval(interval)
  }, [])

  // History list
  const historyList = useMemo(() => {
    if (!historyOpen || typeof window === "undefined") return []
    try {
      const raw = getActiveLocalItem(HISTORY_STORAGE_KEY)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  }, [historyOpen])

  // Journal app names
  const journalAppNames = useMemo(() => {
    if (typeof window === "undefined") return []
    try {
      const raw = getActiveLocalItem("projects")
      if (!raw) return []
      const list = JSON.parse(raw)
      if (!Array.isArray(list)) return []
      const names = list.map((p: any) => p?.appName).filter(Boolean)
      return Array.from(new Set(names)) as string[]
    } catch {
      return []
    }
  }, [isOpen])

  // Google Account options (uses user's saved/active account roster instead of generic placeholders)
  const googleAccountOptions = useMemo(() => {
    const activeTr = data.trackers[data.activeTrackerIndex] || data.trackers[0]
    const base = resolveActiveRoster(data.trackers, activeTr)
    const custom = data.options.customGoogleAccounts || []
    return Array.from(new Set([...base, ...custom]))
  }, [data.trackers, data.activeTrackerIndex, data.options.customGoogleAccounts, resolveActiveRoster])

  // Set initial quick log account
  useEffect(() => {
    if (googleAccountOptions.length > 0 && !quickLogAccount) {
      setQuickLogAccount(googleAccountOptions[0])
    }
  }, [googleAccountOptions, quickLogAccount])

  // Save custom agents to localStorage
  useEffect(() => {
    saveCustomAgents(customAgents)
  }, [customAgents])

  // Save day filter
  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveLocalItem(DAY_FILTER_KEY, dayFilter)
    }
  }, [dayFilter])

  // Save sort mode
  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveLocalItem(SORT_MODE_KEY, sortMode)
    }
  }, [sortMode])

  // Save notes expanded state
  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveLocalItem(NOTES_EXPANDED_KEY, notesExpanded ? "true" : "false")
    }
  }, [notesExpanded])

  const formatSyncTime = () =>
    new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

  // Pull from Supabase (one small read per load; focus/visibility throttled to 60s)
  const performCloudPull = useCallback(
    async (opts: { force?: boolean; respectThrottle?: boolean; isInitial?: boolean } = {}) => {
      if (!user?.id || isLocked) return
      setCloudSyncState("syncing")
      setQueuedCount(loadOfflineQueue(user.id).length)
      const backupStatus = getMergeBackupStatus(user.id)
      setBackupOlderThan30Days(backupStatus.olderThan30Days)

      const res = await fetchAgTrackerCloud(user.id, {
        force: opts.force,
        respectThrottle: opts.respectThrottle,
      })

      if (res.missingTable) {
        setCloudMissingTable(true)
        setCloudSyncState("synced")
        return
      }
      setCloudMissingTable(false)

      if (res.error) {
        setCloudSyncState(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error")
        return
      }

      remoteAccountsRef.current = res.accounts
      const nextBase: Record<string, string> = {}
      for (const a of res.accounts) nextBase[a.id] = a.updated_at
      baseUpdatedAtRef.current = nextBase
      prevAccountIdsRef.current = new Set(res.accounts.map((a) => a.id))

      // Compare local browser data vs cloud for one-time merge prompt
      const localCloud = trackerDataToCloudRecords(data)
      const hasMeaningfulLocal = data.trackers.some((tr) => !isTrackerUntouchedPlaceholder(tr))
      if (res.accounts.length === 0) {
        if (hasMeaningfulLocal && localCloud.accounts.length > 0) {
          const candidates = computeBrowserMergePlan(localCloud.accounts, [])
          setMergeCandidates(candidates)
          if (opts.isInitial && candidates.length > 0) {
            setMergeModalOpen(true)
          }
        } else {
          setMergeCandidates([])
        }
      } else {
        const candidates = hasMeaningfulLocal
          ? computeBrowserMergePlan(localCloud.accounts, res.accounts)
          : []
        if (opts.isInitial && candidates.length > 0) {
          setMergeCandidates(candidates)
        } else {
          setMergeCandidates([])
          const hydrated = cloudRecordsToTrackerData(res.accounts, data.options)
          if (hydrated) {
            setData(hydrated)
            try {
              setActiveLocalItem(STORAGE_KEY, JSON.stringify(hydrated))
            } catch {}
          }
        }
      }

      setLastSyncedLabel(formatSyncTime())
      setCloudSyncState(loadOfflineQueue(user.id).length > 0 ? "offline" : "synced")
    },
    [user?.id, isLocked, data]
  )

  // Initial pull on open + 60s-throttled focus/visibility refetch + online queue flush (zero polling!)
  useEffect(() => {
    if (!isOpen || !user?.id || isLocked) return
    void performCloudPull({ force: true, isInitial: true })

    const onFocusOrVisible = () => {
      if (document.visibilityState === "hidden") return
      void performCloudPull({ force: false, respectThrottle: true })
    }
    const onOnline = async () => {
      if (!user?.id) return
      const flushed = await flushOfflineQueue(user.id)
      setQueuedCount(loadOfflineQueue(user.id).length)
      if (flushed.conflicts.length > 0) {
        setConflicts(flushed.conflicts)
      } else if (flushed.flushed > 0) {
        sonnerToast.success(`Synced ${flushed.flushed} queued change${flushed.flushed === 1 ? "" : "s"}`)
        void performCloudPull({ force: true })
      }
    }

    window.addEventListener("focus", onFocusOrVisible)
    document.addEventListener("visibilitychange", onFocusOrVisible)
    window.addEventListener("online", onOnline)
    return () => {
      window.removeEventListener("focus", onFocusOrVisible)
      document.removeEventListener("visibilitychange", onFocusOrVisible)
      window.removeEventListener("online", onOnline)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user?.id, isLocked])

  // Debounced auto-save (instant local cache + optimistic Supabase write with concurrency check)
  const triggerSave = useCallback((newData: AgTrackerStorageData) => {
    setSaveStatus("saving")
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = setTimeout(async () => {
      try {
        if (!getActiveStorageUserId() && !user?.id) {
          setSaveStatus("saved")
          return
        }
        setActiveLocalItem(STORAGE_KEY, JSON.stringify(newData))
        setSaveStatus("saved")

        if (user?.id && !isLocked && !cloudMissingTable) {
          setCloudSyncState("syncing")
          const { accounts, agents } = trackerDataToCloudRecords(newData)
          const nextIdSet = new Set(accounts.map((a) => a.id))
          const deletedIds = Array.from(prevAccountIdsRef.current).filter((id) => !nextIdSet.has(id))
          const res = await syncAgTrackerChangesToCloud(
            user.id,
            accounts,
            agents,
            baseUpdatedAtRef.current,
            deletedIds
          )
          if (res.conflicts.length > 0) {
            setConflicts(res.conflicts)
            setCloudSyncState("error")
          } else if (res.offline) {
            setQueuedCount(loadOfflineQueue(user.id).length)
            setCloudSyncState("offline")
          } else if (res.ok) {
            baseUpdatedAtRef.current = { ...baseUpdatedAtRef.current, ...res.updatedTimestamps }
            prevAccountIdsRef.current = nextIdSet
            setQueuedCount(loadOfflineQueue(user.id).length)
            setLastSyncedLabel(formatSyncTime())
            setCloudSyncState("synced")
          } else {
            setCloudSyncState("error")
          }
        }
      } catch {
        setCloudSyncState("error")
      }
    }, 500)
  }, [user?.id, isLocked, cloudMissingTable])

  const updateData = useCallback(
    (updater: (prev: AgTrackerStorageData) => AgTrackerStorageData) => {
      setData((prev) => {
        const next = updater(prev)
        triggerSave(next)
        return next
      })
    },
    [triggerSave]
  )

  // Hydrate user-scoped storage if user.id arrived after initial render, and hydrate
  // user's saved account roster from Supabase user_metadata (per-user, never hardcoded)
  // so untouched generic placeholder days immediately reflect their saved accounts.
  useEffect(() => {
    if (!user?.id) return
    let cancelled = false

    const applySavedRoster = (roster: string[], baseOverride?: AgTrackerStorageData) => {
      if (roster.length > 0) {
        writeLocalSavedRoster(roster)
        lastSyncedRosterRef.current = JSON.stringify(roster)
      }
      setData((prev) => {
        const source = baseOverride || prev
        let changed = false
        const updatedTrackers =
          roster.length > 0
            ? source.trackers.map((tr) => {
                if (!isTrackerUntouchedPlaceholder(tr)) return tr
                changed = true
                return {
                  ...tr,
                  rows: roster.map((label, rIdx) => ({
                    id: "r-" + rIdx + "-" + Math.random().toString(36).substring(2, 7),
                    label,
                    lines: createDefaultLines(),
                  })),
                }
              })
            : source.trackers
        if (!changed && !baseOverride) return prev
        const next = changed ? { ...source, trackers: updatedTrackers } : source
        if (changed) triggerSave(next)
        return next
      })
    }

    let baseFromUserStorage: AgTrackerStorageData | undefined
    if (loadedUserIdRef.current !== user.id) {
      setActiveStorageUserId(user.id)
      loadedUserIdRef.current = user.id
      baseFromUserStorage = getInitialData()
    }

    const savedLocal = readLocalSavedRoster()
    const effectiveSaved = savedLocal.length > 0 ? savedLocal : userMetadataRoster
    if (effectiveSaved.length > 0) {
      applySavedRoster(effectiveSaved, baseFromUserStorage)
    } else {
      if (baseFromUserStorage) {
        applySavedRoster([], baseFromUserStorage)
      }
      // If cached session metadata doesn't have the roster yet (e.g. seeded externally while signed in),
      // fetch fresh Auth user metadata once for this session without polling or DB queries.
      if (fetchedFreshMetaForRef.current !== user.id) {
        fetchedFreshMetaForRef.current = user.id
        supabase.auth
          .getUser()
          .then(({ data: authData }) => {
            if (cancelled) return
            const raw = authData?.user?.user_metadata?.slh_ag_account_roster
            if (!Array.isArray(raw)) return
            const cleaned = Array.from(
              new Set(raw.map((x: any) => (typeof x === "string" ? x.trim() : "")).filter(Boolean))
            )
            if (!isGenericPlaceholderRoster(cleaned)) {
              applySavedRoster(cleaned)
            }
          })
          .catch(() => {})
      }
    }

    return () => {
      cancelled = true
    }
  }, [user?.id, userMetadataRoster, triggerSave])

  // Persist non-generic row labels whenever the user customizes their account roster
  useEffect(() => {
    if (!user?.id) return
    const activeTr = data.trackers[data.activeTrackerIndex] || data.trackers[0]
    const labels = extractNonGenericLabels(activeTr)
    if (labels.length === 0) return
    const serialized = JSON.stringify(labels)
    if (serialized === lastSyncedRosterRef.current) return
    writeLocalSavedRoster(labels)
    // Only sync to Supabase user_metadata if it differs from what is already in user_metadata
    const metaSerialized = JSON.stringify(userMetadataRoster)
    lastSyncedRosterRef.current = serialized
    if (serialized === metaSerialized) return
    if (rosterSyncTimerRef.current) clearTimeout(rosterSyncTimerRef.current)
    rosterSyncTimerRef.current = setTimeout(() => {
      supabase.auth
        .updateUser({ data: { slh_ag_account_roster: labels } })
        .catch(() => {})
    }, 1500)
    return () => {
      if (rosterSyncTimerRef.current) clearTimeout(rosterSyncTimerRef.current)
    }
  }, [data.trackers, data.activeTrackerIndex, user?.id, userMetadataRoster])

  const handleImmediateClose = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      try {
        setActiveLocalItem(STORAGE_KEY, JSON.stringify(data))
      } catch {}
    }
    onClose()
  }, [data, onClose])

  // Escape key handler
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (manageDaysOpen) { setManageDaysOpen(false); return }
        if (dayDetailsOpen) { setDayDetailsOpen(false); return }
        if (dataMenuOpen) { setDataMenuOpen(false); return }
        if (dateEditPopover !== null) { setDateEditPopover(null); return }
        if (statusMenu !== null) { setStatusMenu(null); return }
        if (toast !== null) { setToast(null); return }
        if (helpOpen) { setHelpOpen(false); return }
        if (quickLogOpen) { setQuickLogOpen(false); return }
        if (historyOpen) { setHistoryOpen(false); return }
        if (reportsOpen) { setReportsOpen(false); return }
        if (fullScreenNotes !== null) { setFullScreenNotes(null); return }
        if (agentsModalOpen) { setAgentsModalOpen(false); return }
        if (manageOptionsOpen) { setManageOptionsOpen(false); return }
        handleImmediateClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, manageDaysOpen, dayDetailsOpen, dataMenuOpen, dateEditPopover, statusMenu, toast, quickLogOpen, historyOpen, reportsOpen, fullScreenNotes, agentsModalOpen, manageOptionsOpen, helpOpen, handleImmediateClose])

  // Active tracker
  const activeIndex = Math.min(Math.max(0, data.activeTrackerIndex), Math.max(0, data.trackers.length - 1))
  const currentTracker = data.trackers[activeIndex] || data.trackers[0]

  // Save active tab to localStorage
  useEffect(() => {
    if (currentTracker?.id && typeof window !== "undefined") {
      setActiveLocalItem(ACTIVE_TAB_KEY, currentTracker.id)
    }
  }, [currentTracker?.id])

  const updateCurrentTracker = (updater: (prev: AccountTracker) => AccountTracker) => {
    updateData((prev) => {
      const newTrackers = [...prev.trackers]
      newTrackers[activeIndex] = updater(newTrackers[activeIndex])
      return { ...prev, trackers: newTrackers }
    })
  }

  // Sorted day options for Day dropdown (newest first)
  const sortedDayOptions = useMemo(() => {
    return data.trackers
      .map((tracker, origIdx) => ({
        origIdx,
        id: tracker.id,
        day: tracker.day || "",
        appName: tracker.appName || "",
        label: `${tracker.day ? formatDisplayDateOnly(tracker.day) : "No Date"}${tracker.appName ? ` – ${tracker.appName}` : ""}`,
      }))
      .sort((a, b) => (b.day || "").localeCompare(a.day || ""))
  }, [data.trackers])

  // Previous tracker (earliest day before current tracker)
  const prevTracker = useMemo(() => {
    if (!currentTracker?.day) return null
    const earlier = data.trackers
      .filter((t) => t.day && t.day < currentTracker.day)
      .sort((a, b) => b.day.localeCompare(a.day))
    return earlier[0] || null
  }, [data.trackers, currentTracker?.day])

  const getPrevAgentData = useCallback(
    (accountLabel: string, agentName: string) => {
      if (!prevTracker) return null
      const pRow = prevTracker.rows?.find((r) => r.label.trim() === accountLabel.trim())
      if (!pRow) return null
      const pLine = pRow.lines
        ?.filter((l) => l.agent === agentName)
        .sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
      if (!pLine || (!pLine.usedOn && !pLine.status)) return null
      return pLine
    },
    [prevTracker]
  )

  const getAccountLatestUsedOn = useCallback(
    (accountLabel: string, currentRow: TrackerRow) => {
      let latest = ""
      for (const l of currentRow.lines) {
        if (l.usedOn && (!latest || l.usedOn > latest)) latest = l.usedOn
      }
      if (latest) return latest
      for (const tr of data.trackers) {
        const r = tr.rows?.find((row) => row.label.trim() === accountLabel.trim())
        if (r) {
          for (const l of r.lines || []) {
            if (l.usedOn && (!latest || l.usedOn > latest)) latest = l.usedOn
          }
        }
      }
      return latest
    },
    [data.trackers]
  )

  const handleOpenDataMenu = useCallback((el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const top = rect.bottom + 4
    const right = Math.max(8, window.innerWidth - rect.right)
    setDataMenuPos({ top, right })
    setDataMenuOpen(true)
  }, [])

  const handleOpenDayDetails = useCallback((el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const top = rect.bottom + 4
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 300))
    setDetailsPos({ top, left })
    setDayDetailsOpen(true)
  }, [])

  const handleDeleteDays = useCallback(
    (idsToDelete: string[]) => {
      updateData((prev) => {
        const idSet = new Set(idsToDelete)
        const activeTracker = prev.trackers[prev.activeTrackerIndex]
        const rosterLabels = resolveActiveRoster(prev.trackers, activeTracker)
        const remaining = prev.trackers.filter((t) => !idSet.has(t.id))
        const defaultAgents = loadSavedDefaultAgents()
        const newTrackers =
          remaining.length > 0
            ? remaining
            : [createDefaultTracker(0, rosterLabels, () => defaultAgents)]
        let newActive = prev.activeTrackerIndex
        if (newActive >= newTrackers.length) newActive = newTrackers.length - 1
        if (remaining.length === 0 || (activeTracker && idSet.has(activeTracker.id))) {
          newActive = 0
        } else if (activeTracker) {
          const idx = newTrackers.findIndex((t) => t.id === activeTracker.id)
          if (idx >= 0) newActive = idx
        }
        return { ...prev, trackers: newTrackers, activeTrackerIndex: newActive }
      })
    },
    [updateData, resolveActiveRoster]
  )

  const handleCreateTrackerForDate = useCallback(
    (ymd: string, appLabel = "", tags: string[] = []) => {
      const cleanYmd = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : getLocalDateStr()
      const cleanApp = appLabel.trim() || tags[0] || ""
      updateData((prev) => {
        const activeTr = prev.trackers[prev.activeTrackerIndex]
        const rosterLabels = resolveActiveRoster(prev.trackers, activeTr)
        const defaultAgents = loadSavedDefaultAgents()
        const newTr: AccountTracker = {
          ...createDefaultTracker(prev.trackers.length, rosterLabels, () => defaultAgents),
          id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          day: cleanYmd,
          title: formatDisplayDateOnly(cleanYmd),
          appName: cleanApp,
          appTags: tags.length > 0 ? tags : cleanApp ? [cleanApp] : [],
        }
        const nextTrackers = [...prev.trackers, newTr]
        return { ...prev, trackers: nextTrackers, activeTrackerIndex: nextTrackers.length - 1 }
      })
      setStatusDateMenuOpen(null)
    },
    [updateData, resolveActiveRoster]
  )

  const handleDuplicateLastTracker = useCallback(() => {
    updateData((prev) => {
      const src = prev.trackers[prev.activeTrackerIndex] || prev.trackers[prev.trackers.length - 1]
      if (!src) return prev
      const todayYmd = getLocalDateStr()
      const clonedRows = (src.rows || []).map((r) => ({
        ...r,
        id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        lines: (r.lines || []).map((l) => ({
          ...l,
          id: `l-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        })),
      }))
      const newTr: AccountTracker = {
        ...src,
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        day: todayYmd,
        title: formatDisplayDateOnly(todayYmd),
        rows: clonedRows,
        appTags: Array.isArray(src.appTags) ? [...src.appTags] : src.appName ? [src.appName] : [],
      }
      const nextTrackers = [...prev.trackers, newTr]
      return { ...prev, trackers: nextTrackers, activeTrackerIndex: nextTrackers.length - 1 }
    })
    setStatusDateMenuOpen(null)
    sonnerToast.success("Duplicated tracker for today")
  }, [updateData])

  const handleAddCustomAppName = useCallback(
    (name: string) => {
      const clean = name.trim()
      if (!clean) return
      if (allTrackerAppNames.some((n) => n.toLowerCase() === clean.toLowerCase())) {
        sonnerToast.error(`"${clean}" already exists`)
        return
      }
      updateData((prev) => ({
        ...prev,
        options: {
          ...prev.options,
          customAppNames: [...(prev.options.customAppNames || []), clean],
        },
      }))
      setNewCustomAppName("")
    },
    [allTrackerAppNames, updateData]
  )

  const handleRenameCustomAppName = useCallback(
    (oldName: string, nextName: string) => {
      const cleanNext = nextName.trim()
      if (!cleanNext || cleanNext.toLowerCase() === oldName.toLowerCase()) {
        setRenameAppTarget(null)
        return
      }
      if (
        allTrackerAppNames.some(
          (n) => n.toLowerCase() === cleanNext.toLowerCase() && n.toLowerCase() !== oldName.toLowerCase()
        )
      ) {
        sonnerToast.error(`"${cleanNext}" already exists`)
        return
      }
      updateData((prev) => ({
        ...prev,
        options: {
          ...prev.options,
          customAppNames: (prev.options.customAppNames || []).map((n) =>
            n.toLowerCase() === oldName.toLowerCase() ? cleanNext : n
          ),
        },
        trackers: prev.trackers.map((tr) => ({
          ...tr,
          appName: tr.appName?.toLowerCase() === oldName.toLowerCase() ? cleanNext : tr.appName,
          appTags: Array.isArray(tr.appTags)
            ? tr.appTags.map((t) => (t.toLowerCase() === oldName.toLowerCase() ? cleanNext : t))
            : tr.appTags,
        })),
      }))
      setRenameAppTarget(null)
    },
    [allTrackerAppNames, updateData]
  )

  const handleDeleteCustomAppName = useCallback(
    (target: string) => {
      const count = data.trackers.filter((tr) =>
        getTrackerTags(tr).some((t) => t.toLowerCase() === target.toLowerCase())
      ).length
      if (
        !window.confirm(
          `Delete "${target}"?${count > 0 ? ` It will be removed from ${count} tracker${count === 1 ? "" : "s"}.` : ""}`
        )
      ) {
        return
      }
      updateData((prev) => ({
        ...prev,
        options: {
          ...prev.options,
          customAppNames: (prev.options.customAppNames || []).filter(
            (n) => n.toLowerCase() !== target.toLowerCase()
          ),
        },
        trackers: prev.trackers.map((tr) => ({
          ...tr,
          appName: tr.appName?.toLowerCase() === target.toLowerCase() ? "" : tr.appName,
          appTags: Array.isArray(tr.appTags)
            ? tr.appTags.filter((t) => t.toLowerCase() !== target.toLowerCase())
            : tr.appTags,
        })),
      }))
    },
    [data.trackers, updateData]
  )

  const handleMoveCustomAppName = useCallback(
    (idx: number, dir: -1 | 1) => {
      updateData((prev) => {
        const list = [...(prev.options.customAppNames || [])]
        const target = idx + dir
        if (target < 0 || target >= list.length) return prev
        const [item] = list.splice(idx, 1)
        list.splice(target, 0, item)
        return { ...prev, options: { ...prev.options, customAppNames: list } }
      })
    },
    [updateData]
  )

  // Account readiness calc
  const { readyCount, currentlyActiveAccount, bestNextAccount } = useMemo(() => {
    const nowMs = Date.now()
    const allAccounts = googleAccountOptions
    let activeAccount = ""
    let latestActiveTime = 0

    const stats = allAccounts.map((acct) => {
      let timesUsed = 0, latestUsedMs = 0, latestNextMs = 0, latestLineStatus = ""
      for (const tr of data.trackers) {
        for (const row of tr.rows || []) {
          for (const line of row.lines || []) {
            const lineAcct = line.googleAccount?.trim() || row.label.trim()
            if (lineAcct === acct) {
              if (line.usedOn) {
                timesUsed++
                const uTime = new Date(line.usedOn).getTime()
                if (uTime > latestUsedMs) { latestUsedMs = uTime; latestLineStatus = line.status || "" }
              } else if (line.status && !latestLineStatus) { latestLineStatus = line.status }
              if (line.nextAvailable) {
                const nTime = new Date(line.nextAvailable).getTime()
                if (nTime > latestNextMs) latestNextMs = nTime
              }
            }
          }
        }
      }
      // "Done" never counts as currently using
      if ((latestLineStatus === "In use" || latestLineStatus === "Low") && latestUsedMs > latestActiveTime) {
        latestActiveTime = latestUsedMs
        activeAccount = acct
      }
      const isReadyNow = (latestNextMs > 0 && latestNextMs <= nowMs) || (latestNextMs === 0 && timesUsed === 0)
      return { acct, timesUsed, latestUsedMs, latestNextMs, isReadyNow }
    })

    const readyNowAccounts = stats.filter((s) => s.isReadyNow)
    let best = ""
    if (readyNowAccounts.length > 0) {
      const neverUsed = readyNowAccounts.filter((s) => s.timesUsed === 0)
      if (neverUsed.length > 0) { best = neverUsed[0].acct }
      else { readyNowAccounts.sort((a, b) => a.latestUsedMs - b.latestUsedMs); best = readyNowAccounts[0].acct }
    } else {
      const waiting = stats.filter((s) => s.latestNextMs > nowMs)
      if (waiting.length > 0) { waiting.sort((a, b) => a.latestNextMs - b.latestNextMs); best = waiting[0].acct }
      else if (allAccounts.length > 0) { best = allAccounts[0] }
    }
    return { readyCount: readyNowAccounts.length, currentlyActiveAccount: activeAccount, bestNextAccount: best }
  }, [googleAccountOptions, data.trackers])

  // Today strip data
  const todayStripData = useMemo(() => {
    const rows = currentTracker.rows
    const agentNames = ["Gemini", "Claude"]
    let usedTodayCount = 0
    const finishChips: { account: string; agent: string }[] = []
    let nextAccount = ""

    for (const row of rows) {
      const linesByAgent: Record<string, TrackerRowLine[]> = {}
      for (const ag of agentNames) {
        linesByAgent[ag] = row.lines.filter((l) => l.agent === ag)
      }

      // Count any line used today
      const anyUsedToday = row.lines.some((l) => l.usedOn && isToday(l.usedOn))
      if (anyUsedToday) usedTodayCount++

      const geminiLatest = linesByAgent["Gemini"].sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
      const claudeLatest = linesByAgent["Claude"].sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]

      const geminiUsedToday = geminiLatest && isToday(geminiLatest.usedOn)
      const claudeUsedToday = claudeLatest && isToday(claudeLatest.usedOn)
      const geminiDone = geminiLatest && geminiLatest.status === "Done"
      const claudeDone = claudeLatest && claudeLatest.status === "Done"

      if (geminiUsedToday && !claudeUsedToday && !claudeDone) {
        finishChips.push({ account: row.label, agent: "Claude" })
      } else if (claudeUsedToday && !geminiUsedToday && !geminiDone) {
        finishChips.push({ account: row.label, agent: "Gemini" })
      }

      if (!nextAccount && !anyUsedToday) {
        const allDone = row.lines.every((l) => l.status === "Done")
        if (!allDone) nextAccount = row.label
      }
    }

    return { usedTodayCount, finishChips, nextAccount }
  }, [currentTracker.rows, nowTick])

  // Day filter + status note search / Has a note / Reason filter logic
  const filteredRows = useMemo(() => {
    const q = noteSearchQuery.trim().toLowerCase()
    return currentTracker.rows.filter((row) => {
      if (dayFilter !== "all") {
        const anyUsedToday = row.lines.some((l) => l.usedOn && isToday(l.usedOn))
        const allDone = row.lines.every((l) => l.status === "Done")
        if (dayFilter === "used-today" && !anyUsedToday) return false
        if (dayFilter === "not-used-today" && (anyUsedToday || allDone)) return false
        if (dayFilter === "finish-today") {
          const agentNames = ["Gemini", "Claude"]
          const linesByAgent: Record<string, TrackerRowLine[]> = {}
          for (const ag of agentNames) linesByAgent[ag] = row.lines.filter((l) => l.agent === ag)
          const geminiLatest = linesByAgent["Gemini"].sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
          const claudeLatest = linesByAgent["Claude"].sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
          const geminiUsedToday = geminiLatest && isToday(geminiLatest.usedOn)
          const claudeUsedToday = claudeLatest && isToday(claudeLatest.usedOn)
          const geminiDone = geminiLatest && geminiLatest.status === "Done"
          const claudeDone = claudeLatest && claudeLatest.status === "Done"
          if (
            !((geminiUsedToday && !claudeUsedToday && !claudeDone) ||
              (claudeUsedToday && !geminiUsedToday && !geminiDone))
          ) {
            return false
          }
        }
      }

      const hasRowNote = Boolean(
        (row.note && row.note.trim()) ||
        (row.statusReason && row.statusReason.trim()) ||
        (row.statusNote && row.statusNote.trim()) ||
        row.lines.some((l) => l.notes && l.notes.trim())
      )
      if (hasNoteFilter && !hasRowNote) return false
      if (reasonFilter && (row.statusReason || "") !== reasonFilter) return false

      if (q) {
        const hay = [
          row.label,
          row.note || "",
          row.statusReason || "",
          row.statusNote || "",
          ...row.lines.flatMap((l) => [l.agent || "", l.status || "", l.notes || ""]),
        ]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }

      return true
    })
  }, [currentTracker.rows, dayFilter, hasNoteFilter, reasonFilter, noteSearchQuery, nowTick])

  // Sort logic across accounts
  const sortedFilteredRows = useMemo(() => {
    if (sortMode === "manual") return filteredRows

    const getTimestamps = (row: TrackerRow) => {
      let latestUsed = ""
      let latestNext = ""
      for (const line of row.lines) {
        if (line.usedOn && (!latestUsed || line.usedOn > latestUsed)) {
          latestUsed = line.usedOn
        }
        if (line.nextAvailable && (!latestNext || line.nextAvailable > latestNext)) {
          latestNext = line.nextAvailable
        }
      }
      return { latestUsed, latestNext }
    }

    const rowsWithMeta = filteredRows.map((row, origIdx) => ({
      row,
      origIdx,
      ...getTimestamps(row),
    }))

    rowsWithMeta.sort((a, b) => {
      if (sortMode === "used-oldest") {
        if (!a.latestUsed && !b.latestUsed) return a.origIdx - b.origIdx
        if (!a.latestUsed) return -1
        if (!b.latestUsed) return 1
        const cmp = a.latestUsed.localeCompare(b.latestUsed)
        return cmp !== 0 ? cmp : a.origIdx - b.origIdx
      }
      if (sortMode === "used-newest") {
        if (!a.latestUsed && !b.latestUsed) return a.origIdx - b.origIdx
        if (!a.latestUsed) return 1
        if (!b.latestUsed) return -1
        const cmp = b.latestUsed.localeCompare(a.latestUsed)
        return cmp !== 0 ? cmp : a.origIdx - b.origIdx
      }
      if (sortMode === "next-soonest") {
        if (!a.latestNext && !b.latestNext) return a.origIdx - b.origIdx
        if (!a.latestNext) return 1
        if (!b.latestNext) return -1
        const cmp = a.latestNext.localeCompare(b.latestNext)
        return cmp !== 0 ? cmp : a.origIdx - b.origIdx
      }
      if (sortMode === "note-newest") {
        const an = a.row.statusNoteUpdatedAt || ""
        const bn = b.row.statusNoteUpdatedAt || ""
        if (!an && !bn) return a.origIdx - b.origIdx
        if (!an) return 1
        if (!bn) return -1
        return bn.localeCompare(an)
      }
      return a.origIdx - b.origIdx
    })

    return rowsWithMeta.map((item) => item.row)
  }, [filteredRows, sortMode])

  // Scroll and highlight row helper
  const triggerRowHighlight = useCallback((rowKey: string) => {
    setHighlightRowKey(rowKey)
    const el = document.getElementById(`row-${rowKey}`)
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }
    setTimeout(() => {
      setHighlightRowKey(null)
    }, 1500)
  }, [])

  // Freeze order during active editing (when popover or status menu is open)
  const [displayRows, setDisplayRows] = useState(sortedFilteredRows)
  const prevRowsOrderRef = useRef<string[]>([])

  useEffect(() => {
    if (statusMenu === null && dateEditPopover === null) {
      setDisplayRows(sortedFilteredRows)
      // Check if order changed and highlight accounts that moved
      const newOrder = sortedFilteredRows.map((r) => r.label)
      const prevOrder = prevRowsOrderRef.current
      if (prevOrder.length > 0 && prevOrder.join(",") !== newOrder.join(",")) {
        for (let i = 0; i < newOrder.length; i++) {
          if (newOrder[i] !== prevOrder[i]) {
            const actualIdx = currentTracker.rows.findIndex((r) => r.label === newOrder[i])
            if (actualIdx >= 0) {
              const rKey = `row-${actualIdx}-${newOrder[i].replace(/\s+/g, "_")}`
              triggerRowHighlight(rKey)
              break
            }
          }
        }
      }
      prevRowsOrderRef.current = newOrder
    }
  }, [sortedFilteredRows, statusMenu, dateEditPopover, currentTracker.rows, triggerRowHighlight])

  // Handlers
  const handleAddTracker = () => {
    updateData((prev) => {
      const nextIndex = prev.trackers.length
      // Carry over accounts and each account's agent setup from the most recent day block
      const sortedPrev = [...prev.trackers].sort((a, b) => (a.day || "").localeCompare(b.day || ""))
      const mostRecentTracker =
        sortedPrev[sortedPrev.length - 1] ||
        prev.trackers[prev.activeTrackerIndex] ||
        prev.trackers[prev.trackers.length - 1]
      const rosterLabels = resolveActiveRoster(prev.trackers, mostRecentTracker)
      const fallbackAgents = loadSavedDefaultAgents()

      const resolveAgentsForAccount = (label: string): string[] => {
        if (!mostRecentTracker) return fallbackAgents
        const srcRow = mostRecentTracker.rows.find((r) => r.label.trim() === label.trim())
        if (!srcRow) return fallbackAgents
        return getRowAgents(srcRow)
      }

      const newTracker = createDefaultTracker(nextIndex, rosterLabels, resolveAgentsForAccount)
      newTracker.day = toLocalIsoString(new Date()).slice(0, 10)

      if (mostRecentTracker) {
        newTracker.rows = newTracker.rows.map((newRow) => {
          const srcRow = mostRecentTracker.rows.find((r) => r.label.trim() === newRow.label.trim())
          if (!srcRow) return newRow
          const updatedLines = newRow.lines.map((nl) => {
            let bestNext = ""
            for (const sl of srcRow.lines) {
              if (sl.agent === nl.agent && sl.nextAvailable && (!bestNext || sl.nextAvailable > bestNext)) {
                bestNext = sl.nextAvailable
              }
            }
            return bestNext ? { ...nl, nextAvailable: bestNext } : nl
          })
          return { ...newRow, lines: updatedLines }
        })
      }

      const updatedTrackers = [...prev.trackers, newTracker]
      // Sort trackers by day (oldest left, newest right)
      updatedTrackers.sort((a, b) => (a.day || "").localeCompare(b.day || ""))
      const newActiveIdx = updatedTrackers.findIndex((t) => t.id === newTracker.id)
      return { ...prev, trackers: updatedTrackers, activeTrackerIndex: newActiveIdx >= 0 ? newActiveIdx : nextIndex }
    })
  }

  const handleDeleteAllTrackers = () => {
    const count = data.trackers.length
    if (
      !window.confirm(
        `Delete all ${count} date${count === 1 ? "" : "s"} in the AG Tracker? A fresh blank day will be created. This cannot be undone.`
      )
    ) {
      return
    }
    updateData((prev) => {
      const rosterLabels = resolveActiveRoster(prev.trackers, prev.trackers[prev.activeTrackerIndex])
      const defaultAgents = loadSavedDefaultAgents()
      return {
        ...prev,
        trackers: [createDefaultTracker(0, rosterLabels, () => defaultAgents)],
        activeTrackerIndex: 0,
      }
    })
  }

  const handleDeleteTracker = (indexToDelete: number, e: React.MouseEvent) => {
    e.stopPropagation()
    const trackerToDelete = data.trackers[indexToDelete]
    if (!trackerToDelete) return
    const dayStr = trackerToDelete.day ? formatDisplayDateOnly(trackerToDelete.day) : ""
    const name = [dayStr, trackerToDelete.appName || trackerToDelete.title].filter(Boolean).join(" — ")
    const isLast = data.trackers.length <= 1
    const msg = isLast
      ? `Delete "${name}"? A fresh blank day will be created. This cannot be undone.`
      : `Delete "${name}"? This cannot be undone.`
    if (!window.confirm(msg)) return
    updateData((prev) => {
      const rosterLabels = resolveActiveRoster(prev.trackers, prev.trackers[indexToDelete])
      const remaining = prev.trackers.filter((_, idx) => idx !== indexToDelete)
      const defaultAgents = loadSavedDefaultAgents()
      const newTrackers =
        remaining.length > 0
          ? remaining
          : [createDefaultTracker(0, rosterLabels, () => defaultAgents)]
      let newActive = prev.activeTrackerIndex
      if (newActive >= newTrackers.length) newActive = newTrackers.length - 1
      return { ...prev, trackers: newTrackers, activeTrackerIndex: Math.max(0, newActive) }
    })
  }

  const handleAddLine = (rowIndex: number) => {
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const targetRow = { ...newRows[rowIndex] }
      targetRow.lines = [
        ...targetRow.lines,
        createBlankLineForAgent(""),
      ]
      newRows[rowIndex] = targetRow
      return { ...tracker, rows: newRows }
    })
  }

  const handleAddAgentLine = (rowIndex: number, agentName: string) => {
    const cleanAgent = agentName.trim()
    if (!cleanAgent) return
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const targetRow = { ...newRows[rowIndex] }
      targetRow.lines = [...targetRow.lines, createBlankLineForAgent(cleanAgent)]
      newRows[rowIndex] = targetRow
      return { ...tracker, rows: newRows }
    })
  }

  const handleDeleteLine = (rowIndex: number, lineIndex: number) => {
    const targetRow = currentTracker.rows[rowIndex]
    const targetLine = targetRow?.lines?.[lineIndex]
    if (lineHasAgentData(targetLine)) {
      const label = targetLine?.agent ? `"${targetLine.agent}"` : `line #${lineIndex + 1}`
      if (!window.confirm(`Remove ${label} from "${targetRow.label}"? Saved status/dates on this line will be lost.`)) {
        return
      }
    }
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const rowCopy = { ...newRows[rowIndex] }
      rowCopy.lines = rowCopy.lines.filter((_, idx) => idx !== lineIndex)
      newRows[rowIndex] = rowCopy
      return { ...tracker, rows: newRows }
    })
  }

  const handleRemoveAgentFromRow = (rowIndex: number, agentName: string) => {
    const targetRow = currentTracker.rows[rowIndex]
    if (!targetRow) return
    const matchingLines = targetRow.lines.filter((l) => l.agent === agentName)
    const hasData = matchingLines.some(lineHasAgentData)
    if (hasData) {
      if (
        !window.confirm(
          `Remove "${agentName}" from "${targetRow.label}"? Saved status/dates on ${matchingLines.length === 1 ? "this line" : "these lines"} will be lost.`
        )
      ) {
        return
      }
    }
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const rowCopy = { ...newRows[rowIndex] }
      rowCopy.lines = rowCopy.lines.filter((l) => l.agent !== agentName)
      newRows[rowIndex] = rowCopy
      return { ...tracker, rows: newRows }
    })
  }

  const currentDayAgentsSummary = useMemo(() => {
    const counts = new Map<string, { accountCount: number; dataLineCount: number }>()
    for (const row of currentTracker.rows) {
      const rowAgents = getRowAgents(row)
      for (const ag of rowAgents) {
        const cur = counts.get(ag) || { accountCount: 0, dataLineCount: 0 }
        cur.accountCount += 1
        cur.dataLineCount += row.lines.filter((l) => l.agent === ag && lineHasAgentData(l)).length
        counts.set(ag, cur)
      }
    }
    return Array.from(counts.entries()).map(([agent, info]) => ({
      agent,
      ...info,
    }))
  }, [currentTracker.rows])

  const handleBulkRemoveAgent = (agentName: string) => {
    const info = currentDayAgentsSummary.find((x) => x.agent === agentName)
    const dataCount = info?.dataLineCount || 0
    if (
      !window.confirm(
        `Remove "${agentName}" from ALL accounts in this day?${
          dataCount > 0
            ? `\n\n${dataCount} line${dataCount === 1 ? "" : "s"} currently have status/date data that will be lost.`
            : ""
        }`
      )
    ) {
      return
    }
    updateCurrentTracker((tracker) => {
      const nextRows = tracker.rows.map((r) => ({
        ...r,
        lines: r.lines.filter((l) => l.agent !== agentName),
      }))
      if (agentsScope === "going_forward") {
        const remainingAgents = Array.from(
          new Set(nextRows.flatMap((r) => getRowAgents(r)))
        )
        saveDefaultAgents(remainingAgents)
      }
      return { ...tracker, rows: nextRows }
    })
  }

  const handleBulkAddAgent = () => {
    const chosen =
      bulkAddAgentChoice === "__other__" ? bulkAddAgentCustom.trim() : bulkAddAgentChoice.trim()
    if (!chosen) return
    if (
      bulkAddAgentChoice === "__other__" &&
      !DEFAULT_AGENTS.includes(chosen) &&
      !customAgents.includes(chosen)
    ) {
      setCustomAgents((prev) => [...prev, chosen])
    }
    updateCurrentTracker((tracker) => {
      const nextRows = tracker.rows.map((r) => {
        const hasAgent = r.lines.some((l) => l.agent === chosen)
        if (hasAgent) return r
        return { ...r, lines: [...r.lines, createBlankLineForAgent(chosen)] }
      })
      if (agentsScope === "going_forward") {
        const allAgents = Array.from(new Set(nextRows.flatMap((r) => getRowAgents(r))))
        saveDefaultAgents(allAgents)
      }
      return { ...tracker, rows: nextRows }
    })
    if (bulkAddAgentChoice === "__other__") setBulkAddAgentCustom("")
  }

  const handleUpdateLine = (rowIndex: number, lineIndex: number, field: keyof TrackerRowLine, value: any) => {
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const targetRow = { ...newRows[rowIndex] }
      const newLines = [...targetRow.lines]
      const updatedLine = { ...newLines[lineIndex], [field]: value }
      if (field === "status" && value === "Done" && !updatedLine.nextAvailable) {
        const now = new Date()
        const acctName = updatedLine.googleAccount?.trim() || targetRow.label.trim()
        const resetHours = data.options?.accountResetHours?.[acctName] ?? 24
        const nextDate = new Date(now.getTime() + resetHours * 3600 * 1000)
        updatedLine.nextAvailable = toLocalIsoString(nextDate)
      }
      newLines[lineIndex] = updatedLine
      targetRow.lines = newLines
      newRows[rowIndex] = targetRow
      return { ...tracker, rows: newRows }
    })
  }

  const handleUsedOnChoice = (rowIndex: number, lineIndex: number, choice: string) => {
    if (!choice || choice === "Quick Choice…") return
    let nextVal = ""
    if (choice === "Time-Stamp") nextVal = toLocalIsoString(new Date())
    else if (choice === "Clear") nextVal = ""
    handleUpdateLine(rowIndex, lineIndex, "usedOn", nextVal)
  }

  const handleNextAvailableChoice = (rowIndex: number, lineIndex: number, choice: string) => {
    if (!choice || choice === "Quick Choice…") return
    const now = new Date()
    let nextVal = ""
    if (choice === "Time-Stamp") nextVal = toLocalIsoString(now)
    else if (choice === "In 1 hour") nextVal = toLocalIsoString(new Date(now.getTime() + 1 * 60 * 60 * 1000))
    else if (choice === "In 6 hours") nextVal = toLocalIsoString(new Date(now.getTime() + 6 * 60 * 60 * 1000))
    else if (choice === "In 12 hours") nextVal = toLocalIsoString(new Date(now.getTime() + 12 * 60 * 60 * 1000))
    else if (choice === "In 24 hours") nextVal = toLocalIsoString(new Date(now.getTime() + 24 * 60 * 60 * 1000))
    else if (choice === "Tomorrow (same time)") {
      const t = new Date(now); t.setDate(t.getDate() + 1); nextVal = toLocalIsoString(t)
    } else if (choice === "In 7 days") {
      const t = new Date(now); t.setDate(t.getDate() + 7); nextVal = toLocalIsoString(t)
    } else if (choice === "Clear") nextVal = ""
    handleUpdateLine(rowIndex, lineIndex, "nextAvailable", nextVal)
  }

  // Quick Status change with rules:
  // "In use fills an empty Used On with now. Done fills an empty Next Available with now + account reset hours. Never overwrite an existing date."
  const handleStatusChangeWithRules = (rIdx: number, agentName: string, newStatus: string) => {
    const now = new Date()
    const nowIso = toLocalIsoString(now)
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const targetRow = { ...newRows[rIdx] }
      const newLines = [...targetRow.lines]

      let agentLineIdx = -1
      for (let i = newLines.length - 1; i >= 0; i--) {
        if (newLines[i].agent === agentName) { agentLineIdx = i; break }
      }

      if (agentLineIdx !== -1) {
        const line = { ...newLines[agentLineIdx] }
        line.status = newStatus as LineStatus
        if (newStatus === "In use" && !line.usedOn) {
          line.usedOn = nowIso
        }
        if (newStatus === "Done" && !line.nextAvailable) {
          const acctName = line.googleAccount?.trim() || targetRow.label.trim()
          const resetHours = data.options?.accountResetHours?.[acctName] ?? 24
          const nextDate = new Date(now.getTime() + resetHours * 3600 * 1000)
          line.nextAvailable = toLocalIsoString(nextDate)
        }
        newLines[agentLineIdx] = line
      } else {
        let usedOn = ""
        let nextAvailable = ""
        if (newStatus === "In use") usedOn = nowIso
        if (newStatus === "Done") {
          const acctName = targetRow.label.trim()
          const resetHours = data.options?.accountResetHours?.[acctName] ?? 24
          const nextDate = new Date(now.getTime() + resetHours * 3600 * 1000)
          nextAvailable = toLocalIsoString(nextDate)
        }
        newLines.push({
          id: "l-" + Math.random().toString(36).substring(2, 9),
          googleAccount: "",
          usedOn,
          nextAvailable,
          status: newStatus as LineStatus,
          notes: "",
          agent: agentName,
        })
      }

      targetRow.lines = newLines
      if (!targetRow.statusReason && !targetRow.statusNote) {
        targetRow.statusChangedWithoutNote = true
      }
      targetRow.updatedAt = new Date().toISOString()
      newRows[rIdx] = targetRow
      return { ...tracker, rows: newRows }
    })
  }

  // Start button: In use + Used On now (creates line if none)
  const handleStartAgent = (rIdx: number, agentName: string) => {
    const nowIso = toLocalIsoString(new Date())
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const targetRow = { ...newRows[rIdx] }
      const newLines = [...targetRow.lines]

      let agentLineIdx = -1
      for (let i = newLines.length - 1; i >= 0; i--) {
        if (newLines[i].agent === agentName) { agentLineIdx = i; break }
      }

      if (agentLineIdx !== -1) {
        newLines[agentLineIdx] = {
          ...newLines[agentLineIdx],
          usedOn: nowIso,
          status: "In use",
        }
      } else {
        newLines.push({
          id: "l-" + Math.random().toString(36).substring(2, 9),
          googleAccount: "",
          usedOn: nowIso,
          nextAvailable: "",
          status: "In use",
          notes: "",
          agent: agentName,
        })
      }

      targetRow.lines = newLines
      if (!targetRow.statusReason && !targetRow.statusNote) {
        targetRow.statusChangedWithoutNote = true
      }
      targetRow.updatedAt = new Date().toISOString()
      newRows[rIdx] = targetRow
      return { ...tracker, rows: newRows }
    })
  }

  // Done button: status Done (creates line if none, fills Next Available with now + reset hours if empty)
  const handleDoneAgent = (rIdx: number, agentName: string) => {
    const now = new Date()
    updateCurrentTracker((tracker) => {
      const newRows = [...tracker.rows]
      const targetRow = { ...newRows[rIdx] }
      const newLines = [...targetRow.lines]

      let agentLineIdx = -1
      for (let i = newLines.length - 1; i >= 0; i--) {
        if (newLines[i].agent === agentName) { agentLineIdx = i; break }
      }

      if (agentLineIdx !== -1) {
        const line = { ...newLines[agentLineIdx] }
        line.status = "Done"
        if (!line.nextAvailable) {
          const acctName = line.googleAccount?.trim() || targetRow.label.trim()
          const resetHours = data.options?.accountResetHours?.[acctName] ?? 24
          const nextDate = new Date(now.getTime() + resetHours * 3600 * 1000)
          line.nextAvailable = toLocalIsoString(nextDate)
        }
        newLines[agentLineIdx] = line
      } else {
        const acctName = targetRow.label.trim()
        const resetHours = data.options?.accountResetHours?.[acctName] ?? 24
        const nextDate = new Date(now.getTime() + resetHours * 3600 * 1000)
        newLines.push({
          id: "l-" + Math.random().toString(36).substring(2, 9),
          googleAccount: "",
          usedOn: "",
          nextAvailable: toLocalIsoString(nextDate),
          status: "Done",
          notes: "",
          agent: agentName,
        })
      }

      targetRow.lines = newLines
      if (!targetRow.statusReason && !targetRow.statusNote) {
        targetRow.statusChangedWithoutNote = true
      }
      targetRow.updatedAt = new Date().toISOString()
      newRows[rIdx] = targetRow
      return { ...tracker, rows: newRows }
    })
  }

  // Date edit popover — open
  const handleEditDate = useCallback(
    (rIdx: number, agentName: string, field: "usedOn" | "nextAvailable", rect: DOMRect) => {
      const tracker = data.trackers[data.activeTrackerIndex]
      if (!tracker) return
      const row = tracker.rows[rIdx]
      if (!row) return
      const agentLines = row.lines.filter((l) => l.agent === agentName)
      let currentVal = ""
      if (field === "usedOn") {
        for (const l of agentLines) if (l.usedOn && (!currentVal || l.usedOn > currentVal)) currentVal = l.usedOn
      } else {
        for (const l of agentLines) if (l.nextAvailable && (!currentVal || l.nextAvailable > currentVal)) currentVal = l.nextAvailable
      }
      setDateEditPopover({
        rIdx,
        agentName,
        field,
        initialVal: currentVal,
        pos: { top: rect.bottom + 4, left: rect.left },
      })
    },
    [data]
  )

  // Date edit popover — save
  const handleSaveDateEdit = useCallback(
    (rIdx: number, agentName: string, field: "usedOn" | "nextAvailable", val: string) => {
      updateCurrentTracker((tracker) => {
        const newRows = tracker.rows.map((r) => ({ ...r, lines: r.lines.map((l) => ({ ...l })) }))
        const row = newRows[rIdx]
        if (!row) return tracker
        const agentLines = row.lines.filter((l) => l.agent === agentName)
        // Find the line that owns the displayed date (or last agent line, or create new)
        let targetLineIdx = -1
        if (field === "usedOn") {
          let best = ""
          for (let i = 0; i < row.lines.length; i++) {
            const l = row.lines[i]
            if (l.agent === agentName && l.usedOn && (!best || l.usedOn > best)) { best = l.usedOn; targetLineIdx = i }
          }
        } else {
          let best = ""
          for (let i = 0; i < row.lines.length; i++) {
            const l = row.lines[i]
            if (l.agent === agentName && l.nextAvailable && (!best || l.nextAvailable > best)) { best = l.nextAvailable; targetLineIdx = i }
          }
        }
        if (targetLineIdx === -1) {
          // Fall back to any agent line
          for (let i = 0; i < row.lines.length; i++) {
            if (row.lines[i].agent === agentName) { targetLineIdx = i; break }
          }
        }
        if (targetLineIdx === -1) {
          // Create a new line for this agent
          row.lines.push({
            id: "l-" + Math.random().toString(36).substring(2, 9),
            googleAccount: "",
            usedOn: field === "usedOn" ? val : "",
            nextAvailable: field === "nextAvailable" ? val : "",
            status: "",
            notes: "",
            agent: agentName,
          })
        } else {
          row.lines[targetLineIdx] = { ...row.lines[targetLineIdx], [field]: val }
        }
        return { ...tracker, rows: newRows }
      })
    },
    [updateCurrentTracker]
  )

  // Quick Log
  const handleQuickLogStarted = (accountName: string) => {
    if (!accountName) return
    const nowIso = toLocalIsoString(new Date())
    updateCurrentTracker((tr) => {
      const newRows = [...tr.rows]
      let targetRowIdx = newRows.findIndex((r) => r.label.trim().toLowerCase() === accountName.trim().toLowerCase())
      if (targetRowIdx === -1) targetRowIdx = 0
      const targetRow = { ...newRows[targetRowIdx] }
      const newLines = [...targetRow.lines]
      const emptyLineIdx = newLines.findIndex((l) => !l.usedOn && !l.googleAccount && !l.status)
      if (emptyLineIdx !== -1) {
        newLines[emptyLineIdx] = { ...newLines[emptyLineIdx], googleAccount: accountName, usedOn: nowIso, status: "In use" }
      } else {
        newLines.push({ id: "l-" + Math.random().toString(36).substring(2, 9), googleAccount: accountName, usedOn: nowIso, nextAvailable: "", status: "In use", notes: "", agent: "" })
      }
      targetRow.lines = newLines; newRows[targetRowIdx] = targetRow
      return { ...tr, rows: newRows }
    })
    setQuickLogOpen(false); setToast(null)
  }

  const handleQuickLogOutOfTokens = (accountName: string) => {
    if (!accountName) return
    const now = new Date(); const nowIso = toLocalIsoString(now)
    let resetHours = data.options?.accountResetHours?.[accountName] ?? 24
    if (quickLogResetChoice === "5") resetHours = 5
    else if (quickLogResetChoice === "12") resetHours = 12
    else if (quickLogResetChoice === "24") resetHours = 24
    else if (quickLogResetChoice === "72") resetHours = 72
    else if (quickLogResetChoice === "168") resetHours = 168
    else if (quickLogResetChoice === "custom") resetHours = quickLogCustomHours || 24
    const nextAvailDate = new Date(now.getTime() + resetHours * 3600 * 1000)
    const nextAvailIso = toLocalIsoString(nextAvailDate)
    updateCurrentTracker((tr) => {
      const newRows = [...tr.rows]
      let targetRowIdx = newRows.findIndex((r) => r.label.trim().toLowerCase() === accountName.trim().toLowerCase())
      if (targetRowIdx === -1) targetRowIdx = 0
      const targetRow = { ...newRows[targetRowIdx] }
      const newLines = [...targetRow.lines]
      let foundInUseIdx = -1
      for (let i = newLines.length - 1; i >= 0; i--) {
        const line = newLines[i]
        const lineAcct = line.googleAccount?.trim() || targetRow.label.trim()
        if (lineAcct === accountName && line.status === "In use") { foundInUseIdx = i; break }
      }
      if (foundInUseIdx !== -1) {
        newLines[foundInUseIdx] = { ...newLines[foundInUseIdx], status: "Done", nextAvailable: nextAvailIso }
      } else {
        newLines.push({ id: "l-" + Math.random().toString(36).substring(2, 9), googleAccount: accountName, usedOn: nowIso, nextAvailable: nextAvailIso, status: "Done", notes: "", agent: "" })
      }
      targetRow.lines = newLines; newRows[targetRowIdx] = targetRow
      return { ...tr, rows: newRows }
    })
    setQuickLogOpen(false)
    if (bestNextAccount && bestNextAccount !== accountName) {
      setToast({ message: `Switch to: ${bestNextAccount}`, account: bestNextAccount })
    }
  }

  const handleQuickLogRunningLow = (accountName: string) => {
    if (!accountName) return
    const nowIso = toLocalIsoString(new Date())
    updateCurrentTracker((tr) => {
      const newRows = [...tr.rows]
      let targetRowIdx = newRows.findIndex((r) => r.label.trim().toLowerCase() === accountName.trim().toLowerCase())
      if (targetRowIdx === -1) targetRowIdx = 0
      const targetRow = { ...newRows[targetRowIdx] }
      const newLines = [...targetRow.lines]
      let foundInUseIdx = -1
      for (let i = newLines.length - 1; i >= 0; i--) {
        const line = newLines[i]
        const lineAcct = line.googleAccount?.trim() || targetRow.label.trim()
        if (lineAcct === accountName && line.status === "In use") { foundInUseIdx = i; break }
      }
      if (foundInUseIdx !== -1) {
        newLines[foundInUseIdx] = { ...newLines[foundInUseIdx], status: "Low" }
      } else {
        newLines.push({ id: "l-" + Math.random().toString(36).substring(2, 9), googleAccount: accountName, usedOn: nowIso, nextAvailable: "", status: "Low", notes: "", agent: "" })
      }
      targetRow.lines = newLines; newRows[targetRowIdx] = targetRow
      return { ...tr, rows: newRows }
    })
    setQuickLogOpen(false)
  }

  const handleQuickLogDone = (accountName: string) => {
    if (!accountName) return
    updateCurrentTracker((tr) => {
      const newRows = [...tr.rows]
      let targetRowIdx = newRows.findIndex((r) => r.label.trim().toLowerCase() === accountName.trim().toLowerCase())
      if (targetRowIdx === -1) targetRowIdx = 0
      const targetRow = { ...newRows[targetRowIdx] }
      const newLines = [...targetRow.lines]
      let foundIdx = -1
      for (let i = newLines.length - 1; i >= 0; i--) {
        if (newLines[i].status === "In use" || newLines[i].status === "Low") { foundIdx = i; break }
      }
      if (foundIdx !== -1) {
        newLines[foundIdx] = { ...newLines[foundIdx], status: "Done" }
      }
      targetRow.lines = newLines; newRows[targetRowIdx] = targetRow
      return { ...tr, rows: newRows }
    })
    setQuickLogOpen(false)
  }

  // New Cycle
  const handleStartNewCycle = () => {
    const confirmed = window.confirm(
      "Start a new cycle? Entries will be archived and the lines cleared. Each account's last used, next available, and status are carried over so the reports keep working."
    )
    if (!confirmed) return

    const now = new Date()
    const dateStr = now.toISOString().split("T")[0]
    const archiveFilename = `AG-Tracker-Archive-${dateStr}.json`

    try {
      const archiveData = { archiveDate: now.toISOString(), archiveFilename, trackers: data.trackers, options: data.options }
      const blob = new Blob([JSON.stringify(archiveData, null, 2)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a"); a.href = url; a.download = archiveFilename
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url)
    } catch (err) { console.warn("Archive download warning:", err) }

    try {
      const existingHistoryRaw = getActiveLocalItem(HISTORY_STORAGE_KEY)
      let hl = existingHistoryRaw ? JSON.parse(existingHistoryRaw) : []
      if (!Array.isArray(hl)) hl = []
      const newSnapshot = { id: "snapshot-" + Date.now(), date: now.toISOString(), archiveFilename, data: JSON.parse(JSON.stringify(data)) }
      hl.unshift(newSnapshot); hl = hl.slice(0, 10)
      setActiveLocalItem(HISTORY_STORAGE_KEY, JSON.stringify(hl))
    } catch (err) { console.error("Failed to save tracker history snapshot:", err) }

    // Carryover per account+agent key
    try {
      const carryOverMap: Record<string, any> = {}
      for (const tr of data.trackers) {
        const appName = tr.appName || tr.title
        for (const row of tr.rows || []) {
          for (const line of row.lines || []) {
            const ag = line.agent || ""
            const acct = line.googleAccount?.trim() || row.label.trim()
            const key = `${acct}::${ag}`
            if (line.usedOn) {
              const existing = carryOverMap[key]
              const uTime = new Date(line.usedOn).getTime()
              if (!existing || uTime > new Date(existing.usedOn || 0).getTime()) {
                carryOverMap[key] = { accountName: acct, agent: ag, usedOn: line.usedOn, nextAvailable: line.nextAvailable, status: line.status, appName }
              }
            }
          }
        }
      }
      setActiveLocalItem(CARRYOVER_STORAGE_KEY, JSON.stringify(carryOverMap))
    } catch (err) { console.error("Failed to save carryover data:", err) }

    const clearedTrackers: AccountTracker[] = data.trackers.map((tr) => ({
      ...tr,
      rows: tr.rows.map((row) => ({ ...row, lines: createDefaultLines() })),
      trackerNotes: "",
    }))
    const newData: AgTrackerStorageData = { ...data, trackers: clearedTrackers }
    setData(newData); setActiveLocalItem(STORAGE_KEY, JSON.stringify(newData)); setSaveStatus("saved")
    alert("New cycle started! Lines cleared and accounts carried over.")
  }

  const handleRestoreSnapshot = (snapshotData: AgTrackerStorageData) => {
    if (!window.confirm("Restore this cycle? Current tracker data will be replaced.")) return
    setData(snapshotData); setActiveLocalItem(STORAGE_KEY, JSON.stringify(snapshotData))
    setSaveStatus("saved"); setHistoryOpen(false); alert("Cycle restored successfully.")
  }

  const handleExportJson = () => {
    try {
      const historyData = JSON.parse(getActiveLocalItem(HISTORY_STORAGE_KEY) || "[]")
      const carryOverData = JSON.parse(getActiveLocalItem(CARRYOVER_STORAGE_KEY) || "{}")
      const exportPayload = { ...data, history: historyData, carryover: carryOverData }
      const jsonStr = JSON.stringify(exportPayload, null, 2)
      const blob = new Blob([jsonStr], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a"); a.href = url
      a.download = `ag-account-tracker-${new Date().toISOString().split("T")[0]}.json`
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url)
    } catch (err) { alert("Failed to export JSON: " + String(err)) }
  }

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string
        const parsed = JSON.parse(content)
        if (!Array.isArray(parsed.trackers)) throw new Error("Invalid tracker backup format: missing trackers list.")
        if (!window.confirm("Importing this backup will overwrite current trackers. Continue?")) {
          if (fileInputRef.current) fileInputRef.current.value = ""; return
        }
        const migrated = migrateStorageData(parsed)
        if (Array.isArray(parsed.history)) {
          const migratedHistory = convertOutToDoneInObject(parsed.history)
          setActiveLocalItem(HISTORY_STORAGE_KEY, JSON.stringify(migratedHistory))
        }
        if (parsed.carryover && typeof parsed.carryover === "object") {
          const migratedCarryover = convertOutToDoneInObject(parsed.carryover)
          setActiveLocalItem(CARRYOVER_STORAGE_KEY, JSON.stringify(migratedCarryover))
        }
        setData(migrated); setActiveLocalItem(STORAGE_KEY, JSON.stringify(migrated))
        setSaveStatus("saved"); alert("AG Account Tracker data imported successfully!")
      } catch (err) { alert("Failed to import file: " + String(err)) }
      finally { if (fileInputRef.current) fileInputRef.current.value = "" }
    }
    reader.readAsText(file)
  }

  const handleDayChange = useCallback(
    (newDay: string) => {
      const currentId = currentTracker.id
      updateData((prev) => {
        const updated = prev.trackers.map((tr) => (tr.id === currentId ? { ...tr, day: newDay } : tr))
        // Re-order tabs by day: oldest on left, newest on right
        updated.sort((a, b) => (a.day || "").localeCompare(b.day || ""))
        const newActiveIdx = updated.findIndex((tr) => tr.id === currentId)
        return {
          ...prev,
          trackers: updated,
          activeTrackerIndex: newActiveIdx >= 0 ? newActiveIdx : 0,
        }
      })
    },
    [currentTracker?.id, updateData]
  )

  const handleNoteIcon = useCallback(
    (rIdx: number, agentName: string) => {
      const row = currentTracker.rows[rIdx]
      if (!row) return
      const todayStr = getTodayFormatted()
      const header = `[${row.label} – ${todayStr}]:`
      const existing = currentTracker.trackerNotes || ""

      // Only one timestamp per account per day
      if (!existing.includes(`[${row.label} – ${todayStr}`)) {
        const sep = existing.trim() ? (existing.endsWith("\n") ? "\n" : "\n\n") : ""
        const updated = existing + sep + header + " "
        updateCurrentTracker((tr) => ({ ...tr, trackerNotes: updated }))
      }
      setNotesExpanded(true)
      setTimeout(() => {
        if (notesTextareaRef.current) {
          notesTextareaRef.current.focus()
          const len = notesTextareaRef.current.value.length
          notesTextareaRef.current.setSelectionRange(len, len)
        }
      }, 60)
    },
    [currentTracker, updateCurrentTracker]
  )

  const handlePrintPdf = useCallback(() => {
    const win = window.open("", "_blank")
    if (!win) {
      alert("Please allow popups in your browser to view and print the PDF report.")
      return
    }

    const allTrackers = data.trackers

    const buildTrackerHtml = (tracker: AccountTracker) => {
      const dayDate = tracker.day ? tracker.day : toLocalIsoString(new Date()).slice(0, 10)
      const parts = dayDate.split("-")
      const dayFormatted = parts.length === 3 ? `${parts[1]}-${parts[2]}-${parts[0]}` : dayDate
      const appTitle = tracker.appName ? `${dayFormatted} – ${tracker.appName}` : dayFormatted

      const getTimestamps = (row: TrackerRow) => {
        let latestUsed = ""
        let latestNext = ""
        for (const line of row.lines) {
          if (line.usedOn && (!latestUsed || line.usedOn > latestUsed)) latestUsed = line.usedOn
          if (line.nextAvailable && (!latestNext || line.nextAvailable > latestNext)) latestNext = line.nextAvailable
        }
        return { latestUsed, latestNext }
      }

      const rowsCopy = [...tracker.rows].map((row, origIdx) => ({
        row,
        origIdx,
        ...getTimestamps(row),
      }))

      if (sortMode === "used-oldest") {
        rowsCopy.sort((a, b) => {
          if (!a.latestUsed && !b.latestUsed) return a.origIdx - b.origIdx
          if (!a.latestUsed) return -1
          if (!b.latestUsed) return 1
          const cmp = a.latestUsed.localeCompare(b.latestUsed)
          return cmp !== 0 ? cmp : a.origIdx - b.origIdx
        })
      } else if (sortMode === "used-newest") {
        rowsCopy.sort((a, b) => {
          if (!a.latestUsed && !b.latestUsed) return a.origIdx - b.origIdx
          if (!a.latestUsed) return 1
          if (!b.latestUsed) return -1
          const cmp = b.latestUsed.localeCompare(a.latestUsed)
          return cmp !== 0 ? cmp : a.origIdx - b.origIdx
        })
      } else if (sortMode === "next-soonest") {
        rowsCopy.sort((a, b) => {
          if (!a.latestNext && !b.latestNext) return a.origIdx - b.origIdx
          if (!a.latestNext) return 1
          if (!b.latestNext) return -1
          const cmp = a.latestNext.localeCompare(b.latestNext)
          return cmp !== 0 ? cmp : a.origIdx - b.origIdx
        })
      }

      const rowsHtml = rowsCopy
        .map(({ row }, blockIdx) => {
          const bgBand = blockIdx % 2 === 0 ? "#131d33" : "#1a2744"

          const geminiLines = row.lines.filter((l) => l.agent === "Gemini")
          const claudeLines = row.lines.filter((l) => l.agent === "Claude")

          const getAgentData = (lines: TrackerRowLine[]) => {
            let usedOn = ""
            let nextAvail = ""
            let status = ""
            for (const l of lines) {
              if (l.usedOn && (!usedOn || l.usedOn > usedOn)) usedOn = l.usedOn
              if (l.nextAvailable && (!nextAvail || l.nextAvailable > nextAvail)) nextAvail = l.nextAvailable
              if (l.status) status = l.status === "Out" ? "Done" : l.status
            }
            return { usedOn, nextAvail, status }
          }

          const gem = getAgentData(geminiLines)
          const cld = getAgentData(claudeLines)

          const formatBadge = (status: string) => {
            if (!status) return `<span style="color:#64748b;font-size:11px;font-weight:600">Status</span>`
            let bg = "rgba(100,116,139,0.2)"
            let color = "#94a3b8"
            let border = "rgba(100,116,139,0.3)"
            if (status === "In use") {
              bg = "rgba(16,185,129,0.2)"
              color = "#6ee7b7"
              border = "rgba(16,185,129,0.4)"
            } else if (status === "Low") {
              bg = "rgba(245,158,11,0.2)"
              color = "#fcd34d"
              border = "rgba(245,158,11,0.4)"
            } else if (status === "Done") {
              bg = "rgba(239,68,68,0.2)"
              color = "#fca5a5"
              border = "rgba(239,68,68,0.4)"
            }
            return `<span style="display:inline-block;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;background:${bg};color:${color};border:1px solid ${border};letter-spacing:0.02em">${status.toUpperCase()}</span>`
          }

          const formatChip = (dateStr: string, isNext: boolean) => {
            if (!dateStr) return `<span style="color:#64748b">—</span>`
            const formatted = formatDisplayDateTime(dateStr)
            if (!isNext) {
              const dc = dayChip(dateStr)
              const chipHtml = dc
                ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:9999px;font-size:10px;font-weight:600;background:${
                    dc === "Today" ? "rgba(59,130,246,0.25)" : "rgba(156,163,175,0.2)"
                  };color:${dc === "Today" ? "#93c5fd" : "#d1d5db"};border:1px solid ${
                    dc === "Today" ? "rgba(59,130,246,0.4)" : "rgba(156,163,175,0.3)"
                  }">${dc}</span>`
                : ""
              return `<span style="font-size:12px;font-weight:500;white-space:nowrap">${formatted}${chipHtml}</span>`
            } else {
              const rc = readyChip(dateStr)
              const chipHtml =
                rc.label !== "—"
                  ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:9999px;font-size:10px;font-weight:600;background:${
                      rc.cls.includes("ready") ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.25)"
                    };color:${rc.cls.includes("ready") ? "#6ee7b7" : "#fca5a5"};border:1px solid ${
                      rc.cls.includes("ready") ? "rgba(16,185,129,0.4)" : "rgba(239,68,68,0.4)"
                    }">${rc.label}</span>`
                  : ""
              return `<span style="font-size:12px;font-weight:500;white-space:nowrap">${formatted}${chipHtml}</span>`
            }
          }

          return `
            <tr style="background:${bgBand}">
              <td rowspan="2" style="width:150px;padding:6px 10px;border-bottom:1px solid #334155;border-right:1px solid #334155;vertical-align:middle;font-weight:700;font-size:13px;color:#ffffff">
                ${row.label}
              </td>
              <td style="width:70px;padding:5px 8px;border-bottom:1px solid rgba(51,65,85,0.4);border-right:1px solid #334155;font-weight:700;font-size:12px;color:#60a5fa">
                Gemini
              </td>
              <td style="width:90px;padding:5px 8px;border-bottom:1px solid rgba(51,65,85,0.4);border-right:1px solid #334155">
                ${formatBadge(gem.status)}
              </td>
              <td style="width:220px;padding:5px 8px;border-bottom:1px solid rgba(51,65,85,0.4);border-right:1px solid #334155">
                ${formatChip(gem.usedOn, false)}
              </td>
              <td style="width:270px;padding:5px 8px;border-bottom:1px solid rgba(51,65,85,0.4)">
                ${formatChip(gem.nextAvail, true)}
              </td>
            </tr>
            <tr style="background:${bgBand}">
              <td style="width:70px;padding:5px 8px;border-bottom:1px solid #334155;border-right:1px solid #334155;font-weight:700;font-size:12px;color:#a78bfa">
                Claude
              </td>
              <td style="width:90px;padding:5px 8px;border-bottom:1px solid #334155;border-right:1px solid #334155">
                ${formatBadge(cld.status)}
              </td>
              <td style="width:220px;padding:5px 8px;border-bottom:1px solid #334155;border-right:1px solid #334155">
                ${formatChip(cld.usedOn, false)}
              </td>
              <td style="width:270px;padding:5px 8px;border-bottom:1px solid #334155">
                ${formatChip(cld.nextAvail, true)}
              </td>
            </tr>
          `
        })
        .join("")

      return `
        <div class="tracker-page-block" data-tracker-id="${tracker.id}" style="padding:16px;max-width:980px;margin:0 auto 30px auto;background:#0f172a;border-radius:10px;border:1px solid #334155;box-shadow:0 10px 25px rgba(0,0,0,0.5)">
          <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid #334155">
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#ffffff">AG ACCOUNT TRACKER</span>
              <span style="font-size:12px;font-weight:600;padding:2px 8px;border-radius:9999px;background:rgba(59,130,246,0.2);color:#93c5fd;border:1px solid rgba(59,130,246,0.3)">${appTitle}</span>
            </div>
            <span style="font-size:12px;color:#94a3b8">Printed: ${new Date().toLocaleDateString()}</span>
          </div>

          <table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #334155;border-radius:6px;overflow:hidden">
            <thead>
              <tr style="background:#090d16;color:#94a3b8;font-size:11px;text-transform:uppercase;letter-spacing:0.05em">
                <th style="width:150px;padding:8px;text-align:left;border-bottom:2px solid #334155;border-right:1px solid #334155">Row</th>
                <th style="width:70px;padding:8px;text-align:left;border-bottom:2px solid #334155;border-right:1px solid #334155">Agent</th>
                <th style="width:90px;padding:8px;text-align:left;border-bottom:2px solid #334155;border-right:1px solid #334155">Status</th>
                <th style="width:220px;padding:8px;text-align:left;border-bottom:2px solid #334155;border-right:1px solid #334155">Used On</th>
                <th style="width:270px;padding:8px;text-align:left;border-bottom:2px solid #334155">Next Available</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          ${
            tracker.trackerNotes
              ? `
            <div style="margin-top:14px;padding:12px;background:#090d16;border-radius:6px;border:1px solid #334155">
              <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.05em">Tracker Notes:</div>
              <pre style="margin:0;font-size:12px;line-height:1.5;white-space:pre-wrap;font-family:inherit;color:#e2e8f0">${tracker.trackerNotes}</pre>
            </div>
          `
              : ""
          }
        </div>
      `
    }

    const currentTrackerOnly = buildTrackerHtml(currentTracker)
    const allTrackersHtml = allTrackers.map((tr) => buildTrackerHtml(tr)).join("")

    const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>AG Account Tracker – PDF Report</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      background: #060913;
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .no-print {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 10px 16px;
      margin-bottom: 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 4px 12px rgba(0,0,0,0.4);
    }
    .btn {
      padding: 6px 14px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      border: 1px solid rgba(255,255,255,0.2);
      background: #1e293b;
      color: #f1f5f9;
      transition: all 0.15s ease;
    }
    .btn:hover { background: #334155; }
    .btn-primary {
      background: #2563eb;
      border-color: #3b82f6;
      color: #ffffff;
    }
    .btn-primary:hover { background: #1d4ed8; }
    .btn-active {
      background: rgba(59,130,246,0.3) !important;
      border-color: #3b82f6 !important;
      color: #93c5fd !important;
    }
    @media print {
      body { padding: 0 !important; background: #0f172a !important; }
      .no-print { display: none !important; }
      .tracker-page-block {
        page-break-after: always !important;
        break-after: page !important;
        margin: 0 !important;
        padding: 16px !important;
        border: none !important;
        box-shadow: none !important;
      }
      .tracker-page-block:last-child {
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <div style="display:flex;align-items:center;gap:10px">
      <button class="btn btn-primary" onclick="window.print()">🖨 Print / Save as PDF</button>
      <span style="font-size:12px;color:#94a3b8">View:</span>
      <button id="btn-all" class="btn btn-active" onclick="showAll()">All Blocks (${allTrackers.length})</button>
      <button id="btn-current" class="btn" onclick="showCurrent()">Current Block Only</button>
    </div>
    <span style="font-size:12px;color:#94a3b8">Tip: In print preview, choose "Save as PDF" and check "Background graphics".</span>
  </div>

  <div id="container-all">${allTrackersHtml}</div>
  <div id="container-current" style="display:none">${currentTrackerOnly}</div>

  <script>
    function showAll() {
      document.getElementById('container-all').style.display = 'block';
      document.getElementById('container-current').style.display = 'none';
      document.getElementById('btn-all').classList.add('btn-active');
      document.getElementById('btn-current').classList.remove('btn-active');
    }
    function showCurrent() {
      document.getElementById('container-all').style.display = 'none';
      document.getElementById('container-current').style.display = 'block';
      document.getElementById('btn-current').classList.add('btn-active');
      document.getElementById('btn-all').classList.remove('btn-active');
    }
  </script>
</body>
</html>`

    win.document.open()
    win.document.write(fullHtml)
    win.document.close()
  }, [data.trackers, currentTracker, sortMode])

  const handleAddCustomGoogleAccount = () => {
    const trimmed = newOptionInput.trim(); if (!trimmed) return
    updateData((prev) => {
      const existing = prev.options.customGoogleAccounts || []
      if (existing.includes(trimmed)) return prev
      return { ...prev, options: { ...prev.options, customGoogleAccounts: [...existing, trimmed], accountResetHours: { ...(prev.options.accountResetHours || {}), [trimmed]: 24 } } }
    })
    setNewOptionInput("")
  }

  const handleDeleteCustomGoogleAccount = (optToDelete: string) => {
    updateData((prev) => {
      const existing = prev.options.customGoogleAccounts || []
      const updatedHours = { ...(prev.options.accountResetHours || {}) }
      delete updatedHours[optToDelete]
      return { ...prev, options: { ...prev.options, customGoogleAccounts: existing.filter((item) => item !== optToDelete), accountResetHours: updatedHours } }
    })
  }

  const handleUpdateResetHours = (accountName: string, hours: number) => {
    updateData((prev) => ({
      ...prev,
      options: { ...prev.options, accountResetHours: { ...(prev.options.accountResetHours || {}), [accountName]: Math.max(1, hours || 24) } }
    }))
  }

  const handleOpenFullScreenTrackerNotes = () => {
    setFullScreenNotes({
      title: `${currentTracker.appName || currentTracker.title} – Tracker Notes`,
      value: currentTracker.trackerNotes || "",
      customCallback: (newVal) => updateCurrentTracker((tr) => ({ ...tr, trackerNotes: newVal })),
    })
  }

  const handleAppendTodayToNotes = () => {
    const todayStr = getTodayFormatted()
    const heading = `${todayStr}: `
    const existing = currentTracker.trackerNotes || ""
    const separator = existing.trim() ? (existing.endsWith("\n") ? "\n" : "\n\n") : ""
    const updated = existing + separator + heading

    updateCurrentTracker((tr) => ({ ...tr, trackerNotes: updated }))
    setNotesExpanded(true)

    setTimeout(() => {
      if (notesTextareaRef.current) {
        notesTextareaRef.current.focus()
        notesTextareaRef.current.setSelectionRange(updated.length, updated.length)
      }
    }, 50)
  }

  const getRowKey = (row: any, rIdx: number): string =>
    row.id || `row-${rIdx}-${(row.label || `acct-${rIdx}`).replace(/\s+/g, "_")}`

  const toggleRowExpand = (rowKey: string) => {
    setExpandedRows((prev) => {
      const next = { ...prev, [rowKey]: !prev[rowKey] }
      saveExpandedRows(next); return next
    })
  }

  const handleExpandAll = () => {
    const next: Record<string, boolean> = {}
    currentTracker.rows.forEach((r, idx) => { next[getRowKey(r, idx)] = true })
    setExpandedRows(next); saveExpandedRows(next)
  }

  const handleCollapseAll = () => {
    const next: Record<string, boolean> = {}
    currentTracker.rows.forEach((r, idx) => { next[getRowKey(r, idx)] = false })
    setExpandedRows(next); saveExpandedRows(next)
  }

  const allExpanded = useMemo(() => {
    if (currentTracker.rows.length === 0) return false
    return currentTracker.rows.every((r, idx) => {
      const key = getRowKey(r, idx)
      return Boolean(expandedRows[key])
    })
  }, [currentTracker.rows, expandedRows])

  const handleToggleExpandAll = useCallback(() => {
    if (allExpanded) {
      handleCollapseAll()
    } else {
      handleExpandAll()
    }
  }, [allExpanded, currentTracker.rows])

  const handleUpdateAccountFromReport = useCallback(
    (accountName: string, updates: { status?: LineStatus; usedOn?: string; nextAvailable?: string; notes?: string }) => {
      updateCurrentTracker((tr) => {
        let targetRowIndex = -1, targetLineIndex = -1
        for (let r = 0; r < tr.rows.length; r++) {
          for (let l = 0; l < tr.rows[r].lines.length; l++) {
            const line = tr.rows[r].lines[l]
            const lineAccount = line.googleAccount?.trim() || tr.rows[r].label?.trim()
            if (lineAccount === accountName) { targetRowIndex = r; targetLineIndex = l; break }
          }
          if (targetRowIndex !== -1) break
        }
        if (targetRowIndex === -1) {
          const r = tr.rows.findIndex((row) => row.label.trim() === accountName.trim())
          if (r !== -1) { targetRowIndex = r; targetLineIndex = 0 }
        }
        const newRows = tr.rows.map((r) => ({ ...r, lines: r.lines.map((l) => ({ ...l })) }))
        if (targetRowIndex !== -1 && targetLineIndex !== -1) {
          const line = newRows[targetRowIndex].lines[targetLineIndex]
          if (updates.status !== undefined) line.status = updates.status
          if (updates.usedOn !== undefined) line.usedOn = updates.usedOn
          if (updates.nextAvailable !== undefined) line.nextAvailable = updates.nextAvailable
          if (updates.notes !== undefined) line.notes = updates.notes
          if (!line.googleAccount) line.googleAccount = accountName
        } else if (newRows.length > 0) {
          newRows[0].lines.push({
            id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            googleAccount: accountName,
            usedOn: updates.usedOn || "",
            nextAvailable: updates.nextAvailable || "",
            status: updates.status || "",
            notes: updates.notes || "",
            agent: "",
          })
        }
        return { ...tr, rows: newRows }
      })
    },
    [updateCurrentTracker]
  )

  // Render row in compact 16-row view: 2 sub-rows (Gemini + Claude) for each account
  function renderCompactAccountRows(row: TrackerRow, rIdx: number, actualRIdx: number) {
    const rowKey = getRowKey(row, actualRIdx)
    const isExpanded = Boolean(expandedRows[rowKey])
    const isHighlighted = highlightRowKey === rowKey

    let latestUsedOn = ""
    for (const l of row.lines) {
      if (l.usedOn && (!latestUsedOn || l.usedOn > latestUsedOn)) latestUsedOn = l.usedOn
    }

    const usedTodayBorder = row.lines.some((l) => l.usedOn && isToday(l.usedOn))

    // Finish agent tag
    const geminiLines = row.lines.filter((l) => l.agent === "Gemini")
    const claudeLines = row.lines.filter((l) => l.agent === "Claude")
    const geminiLatest = geminiLines.sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
    const claudeLatest = claudeLines.sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
    const geminiUsedToday = geminiLatest && isToday(geminiLatest.usedOn)
    const claudeUsedToday = claudeLatest && isToday(claudeLatest.usedOn)
    const geminiDone = geminiLatest && geminiLatest.status === "Done"
    const claudeDone = claudeLatest && claudeLatest.status === "Done"
    let finishTag = ""
    if (geminiUsedToday && !claudeUsedToday && !claudeDone) finishTag = "Claude"
    else if (claudeUsedToday && !geminiUsedToday && !geminiDone) finishTag = "Gemini"

    const isNextAccount = todayStripData.nextAccount === row.label
    const rowAgents = getRowAgents(row)
    const extraLines = row.lines.length - Math.max(2, rowAgents.length)
    const firstAgent = rowAgents[0] || null
    const extraAgents = rowAgents.slice(1)

    return (
      <React.Fragment key={rowKey}>
        <tr
          id={`row-${rowKey}`}
          className={`ag-subrow ${usedTodayBorder ? "ag-row-blue-border" : ""} ${isHighlighted ? "ag-row-highlight" : ""}`}
        >
          {/* Account label cell (spans all agent sub-rows when collapsed) */}
          <td
            className="ag-subrow-account-cell"
            rowSpan={isExpanded ? 1 : Math.max(1, rowAgents.length)}
            style={{ verticalAlign: "middle", width: "150px", minWidth: "150px", maxWidth: "150px" }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <span style={{ fontWeight: 700, fontSize: "0.8125rem", whiteSpace: "nowrap" }}>{row.label}</span>
                {extraLines > 0 && (
                  <span style={{ fontSize: "0.65rem", padding: "0 4px", background: "rgba(255,255,255,0.1)", borderRadius: "9999px", color: "#9ca3af" }}>
                    +{extraLines}
                  </span>
                )}
              </div>
              <span style={{ fontSize: "0.65rem", color: latestUsedOn ? (isToday(latestUsedOn) ? "#60a5fa" : "#9ca3af") : "#4b5563", whiteSpace: "nowrap" }}>
                {latestUsedOn ? `Last: ${formatDisplayDateTimeNoYear(latestUsedOn)}` : "Never used"}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "3px", flexWrap: "wrap", marginTop: "1px" }}>
                {finishTag && (
                  <span style={{ fontSize: "0.6rem", padding: "1px 4px", background: "rgba(245,158,11,0.2)", color: "#fcd34d", borderRadius: "3px", whiteSpace: "nowrap" }}>
                    Finish {finishTag}
                  </span>
                )}
                {isNextAccount && (
                  <span style={{ fontSize: "0.6rem", padding: "1px 4px", background: "rgba(16,185,129,0.2)", color: "#6ee7b7", borderRadius: "3px", whiteSpace: "nowrap" }}>
                    Next
                  </span>
                )}
                {row.statusChangedWithoutNote && !row.statusReason && !row.statusNote && (
                  <button
                    type="button"
                    onClick={() => setEditingNoteRowId(row.id)}
                    title="Status changed — click to add a reason"
                    style={{ fontSize: "0.58rem", padding: "1px 4px", background: "rgba(245,158,11,0.22)", color: "#fcd34d", border: "1px solid rgba(245,158,11,0.4)", borderRadius: "4px", cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    Add a reason
                  </button>
                )}
                <button
                  type="button"
                  className="ag-tracker-btn"
                  style={{ fontSize: "0.65rem", padding: "0px 4px" }}
                  onClick={() => setEditingNoteRowId((prev) => (prev === row.id ? null : row.id))}
                  title="Edit 'Why this status?' note"
                >
                  <Pencil className="h-2.5 w-2.5 text-sky-400" />
                </button>
                <button
                  type="button"
                  className="ag-tracker-btn"
                  style={{ fontSize: "0.65rem", padding: "0px 4px" }}
                  onClick={() => handleToggleRowLock(actualRIdx)}
                  title={row.locked ? "Unlock account (currently skipped by Bulk agents)" : "Lock account (Bulk agents will skip this row)"}
                >
                  {row.locked ? <Lock className="h-2.5 w-2.5 text-amber-400" /> : <Unlock className="h-2.5 w-2.5 text-slate-500" />}
                </button>
                <button
                  type="button"
                  className="ag-tracker-btn"
                  style={{ fontSize: "0.65rem", padding: "0px 4px", position: "relative" }}
                  onClick={(e) => openAccountNoteEditor(actualRIdx, rowKey, row, e.currentTarget)}
                  title={row.note && row.note.trim() ? `Edit note for ${row.label}` : `Add note for ${row.label}`}
                  aria-label={row.note && row.note.trim() ? `Edit note for ${row.label}` : `Add note for ${row.label}`}
                >
                  <StickyNote className={`h-2.5 w-2.5 ${row.note && row.note.trim() ? "text-amber-400" : "text-slate-400"}`} />
                  {row.note && row.note.trim() && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        top: "1px",
                        right: "1px",
                        width: "5px",
                        height: "5px",
                        borderRadius: "9999px",
                        backgroundColor: "#fbbf24",
                      }}
                    />
                  )}
                </button>
                <button
                  type="button"
                  className="ag-tracker-btn"
                  style={{ fontSize: "0.65rem", padding: "0px 4px", marginLeft: "auto" }}
                  onClick={() => toggleRowExpand(rowKey)}
                  title={isExpanded ? "Collapse row editor" : "Expand row editor"}
                >
                  {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              </div>
              {row.note && row.note.trim() && (() => {
                const noteText = row.note.trim()
                const isNoteExpanded = isExpanded || expandedAccountNoteKeys.has(rowKey)
                const isLongNote = noteText.length > 90 || noteText.includes("\n")
                return (
                  <div style={{ marginTop: "2px", maxWidth: "142px" }}>
                    <button
                      type="button"
                      onClick={(e) => openAccountNoteEditor(actualRIdx, rowKey, row, e.currentTarget)}
                      title="Edit account note"
                      aria-label={`Edit note for ${row.label}`}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        fontSize: "0.64rem",
                        lineHeight: 1.35,
                        color: "#fde68a",
                        background: "rgba(251, 191, 36, 0.08)",
                        border: "1px solid rgba(251, 191, 36, 0.22)",
                        borderRadius: "4px",
                        padding: "3px 5px",
                        cursor: "pointer",
                        wordBreak: "break-word",
                      }}
                    >
                      <span className={isNoteExpanded ? "whitespace-pre-wrap" : "line-clamp-3 whitespace-pre-wrap"}>
                        {noteText}
                      </span>
                    </button>
                    {!isExpanded && isLongNote && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAccountNoteKeys((prev) => {
                            const next = new Set(prev)
                            if (next.has(rowKey)) next.delete(rowKey)
                            else next.add(rowKey)
                            return next
                          })
                        }
                        style={{
                          fontSize: "0.6rem",
                          color: "#38bdf8",
                          background: "transparent",
                          border: "none",
                          padding: "1px 0 0",
                          cursor: "pointer",
                        }}
                      >
                        {isNoteExpanded ? "Show less" : "Show more"}
                      </button>
                    )}
                  </div>
                )
              })()}
              {(row.statusReason || row.statusNote) && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedNoteRowIds((prev) => {
                      const next = new Set(prev)
                      if (next.has(row.id)) next.delete(row.id)
                      else next.add(row.id)
                      return next
                    })
                  }
                  title="Click to expand/collapse full status note"
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "4px",
                    textAlign: "left",
                    fontSize: "0.62rem",
                    color: "#94a3b8",
                    background: "transparent",
                    border: "none",
                    padding: "2px 0 0",
                    cursor: "pointer",
                    maxWidth: "142px",
                  }}
                >
                  <StickyNote className="h-2.5 w-2.5 text-sky-400 shrink-0 mt-0.5" />
                  <span
                    style={
                      expandedNoteRowIds.has(row.id)
                        ? { whiteSpace: "normal", wordBreak: "break-word" }
                        : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
                    }
                  >
                    {row.statusReason ? `${row.statusReason}${row.statusNote ? ` — ${row.statusNote}` : ""}` : row.statusNote}
                  </span>
                </button>
              )}
            </div>
          </td>

          {firstAgent ? (
            <AgentSubRow
              agentName={firstAgent}
              row={row}
              rIdx={actualRIdx}
              onStartAgent={handleStartAgent}
              onDoneAgent={handleDoneAgent}
              onOpenStatusMenu={(ri, ag, rect) => {
                const currentStatus = row.lines.filter((l) => l.agent === ag).sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]?.status || ""
                setStatusMenu({ rIdx: ri, agentName: ag, currentStatus, pos: { top: rect.bottom + 2, left: rect.left } })
              }}
              onEditDate={handleEditDate}
              onNoteIcon={handleNoteIcon}
              onRemoveAgent={handleRemoveAgentFromRow}
            />
          ) : (
            <td colSpan={5} className="ag-subrow-td" style={{ color: "#9ca3af", fontSize: "0.75rem" }}>
              No agents on this account.{" "}
              <button
                type="button"
                className="ag-tracker-btn"
                style={{ fontSize: "0.7rem", padding: "1px 6px", marginLeft: "6px" }}
                onClick={() => toggleRowExpand(rowKey)}
              >
                <Plus className="h-3 w-3" /> Add agent
              </button>
            </td>
          )}
        </tr>

        {extraAgents.map((ag) => (
          <tr key={`${rowKey}-${ag}`} className={`ag-subrow ${isHighlighted ? "ag-row-highlight" : ""}`}>
            <AgentSubRow
              agentName={ag}
              row={row}
              rIdx={actualRIdx}
              onStartAgent={handleStartAgent}
              onDoneAgent={handleDoneAgent}
              onOpenStatusMenu={(ri, agName, rect) => {
                const currentStatus = row.lines.filter((l) => l.agent === agName).sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]?.status || ""
                setStatusMenu({ rIdx: ri, agentName: agName, currentStatus, pos: { top: rect.bottom + 2, left: rect.left } })
              }}
              onEditDate={handleEditDate}
              onNoteIcon={handleNoteIcon}
              onRemoveAgent={handleRemoveAgentFromRow}
            />
          </tr>
        ))}

        {editingNoteRowId === row.id && (
          <tr>
            <td colSpan={6} style={{ padding: "6px 10px", background: "rgba(14,165,233,0.06)" }}>
              <AgStatusNoteEditor
                accountLabel={row.label}
                reason={row.statusReason || ""}
                note={row.statusNote || ""}
                updatedAt={row.statusNoteUpdatedAt}
                onChange={(next) => handleUpdateRowStatusNote(actualRIdx, next)}
                onClose={() => setEditingNoteRowId(null)}
              />
            </td>
          </tr>
        )}

        {isExpanded && (
          <tr>
            <td colSpan={6} style={{ padding: "0", background: "rgba(59,130,246,0.04)" }}>
              <ExpandedRowSection
                row={row}
                rIdx={actualRIdx}
                customAgents={customAgents}
                googleAccountOptions={googleAccountOptions}
                onAddLine={handleAddLine}
                onAddAgentLine={handleAddAgentLine}
                onDeleteLine={handleDeleteLine}
                onUpdateLine={handleUpdateLine}
                onUsedOnChoice={handleUsedOnChoice}
                onNextAvailableChoice={handleNextAvailableChoice}
                onLabelChange={(ri, label) => updateCurrentTracker((tr) => { const newRows = [...tr.rows]; newRows[ri] = { ...newRows[ri], label }; return { ...tr, rows: newRows } })}
                onCollapse={() => toggleRowExpand(rowKey)}
                onDeleteAccount={handleDeleteAccountRow}
                onCustomAgentsChange={(agents) => setCustomAgents(agents)}
              />
            </td>
          </tr>
        )}
      </React.Fragment>
    )
  }

  const handleConfirmBulkAgentPlan = (plan: BulkAgentPlan, excludedIds: Set<string>) => {
    const prevRows = currentTracker.rows
    const prevAgentsSnap: Record<string, string[]> = {}
    for (const r of prevRows) {
      prevAgentsSnap[r.id] = getRowAgentNames(r)
    }
    setPreviousAgentsByRowId(prevAgentsSnap)
    setLastBulkUndoRows(prevRows)

    const nextRows = applyBulkAgentPlanToRows(
      prevRows,
      plan,
      excludedIds,
      () => "l-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6)
    )
    updateCurrentTracker((tr) => ({ ...tr, rows: nextRows }))

    const changedCount = plan.rows.filter(
      (r) => r.willChange && !r.skippedReason && !excludedIds.has(r.rowId)
    ).length
    sonnerToast(`Updated agents on ${changedCount} account${changedCount === 1 ? "" : "s"}`, {
      action: {
        label: "Undo",
        onClick: () => {
          updateCurrentTracker((tr) => ({ ...tr, rows: prevRows }))
          setLastBulkUndoRows(null)
        },
      },
    })
  }

  const handleUndoLastBulkAgentChange = () => {
    if (!lastBulkUndoRows) return
    const restore = lastBulkUndoRows
    updateCurrentTracker((tr) => ({ ...tr, rows: restore }))
    setLastBulkUndoRows(null)
    sonnerToast.success("Restored previous agents")
  }

  const handleUpdateRowStatusNote = (rIdx: number, next: { reason: string; note: string }, agentName?: string) => {
    const nowIso = new Date().toISOString()
    updateCurrentTracker((tr) => {
      const nextRows = [...tr.rows]
      const target = nextRows[rIdx]
      if (!target) return tr
      const cleanReason = next.reason.trim()
      const cleanNote = clampStatusNote(next.note)
      let nextLines = target.lines
      if (agentName) {
        const matchingIndices = target.lines
          .map((l, idx) => (l.agent === agentName ? idx : -1))
          .filter((idx) => idx >= 0)
        const latestLineIdx = matchingIndices.sort((a, b) =>
          (target.lines[b].usedOn || "").localeCompare(target.lines[a].usedOn || "")
        )[0]
        if (latestLineIdx !== undefined) {
          nextLines = target.lines.map((l, idx) =>
            idx === latestLineIdx
              ? {
                  ...l,
                  statusReason: cleanReason,
                  statusNote: cleanNote,
                  statusNoteUpdatedAt: nowIso,
                  statusChangedWithoutNote: false,
                }
              : l
          )
        }
      }
      nextRows[rIdx] = {
        ...target,
        lines: nextLines,
        statusReason: cleanReason,
        statusNote: cleanNote,
        statusNoteUpdatedAt: nowIso,
        statusChangedWithoutNote: false,
        updatedAt: nowIso,
      }
      return { ...tr, rows: nextRows }
    })
  }

  const handleToggleRowLock = (rIdx: number) => {
    updateCurrentTracker((tr) => {
      const nextRows = [...tr.rows]
      const target = nextRows[rIdx]
      if (!target) return tr
      nextRows[rIdx] = { ...target, locked: !target.locked, updatedAt: new Date().toISOString() }
      return { ...tr, rows: nextRows }
    })
  }

  const handleMergeBrowserData = async (
    selectedIds: Set<string>,
    conflictChoices: Record<string, "mine" | "theirs">
  ) => {
    if (!user?.id) return
    // Keep a 30-day backup copy in localStorage before merging
    saveMergeBackupCopy(user.id, JSON.stringify(data))

    const remoteMap = new Map(remoteAccountsRef.current.map((r) => [r.id, r]))
    const toUpload: AgCloudAccountRow[] = []

    for (const c of mergeCandidates) {
      if (!selectedIds.has(c.accountId)) continue
      if (c.kind === "new") {
        toUpload.push(c.localRow)
      } else {
        const choice = conflictChoices[c.accountId] || "mine"
        if (choice === "mine") {
          toUpload.push(c.localRow)
        }
      }
    }

    const agentsToUpload = toUpload.flatMap((acc) =>
      getRowAgentNames({ id: acc.id, label: acc.label, lines: acc.lines_json }).map((ag) => ({
        account_id: acc.id,
        agent: ag,
        enabled: true,
        updated_at: new Date().toISOString(),
      }))
    )

    const forceSet = new Set(toUpload.map((a) => a.id))
    const res = await syncAgTrackerChangesToCloud(
      user.id,
      toUpload,
      agentsToUpload,
      baseUpdatedAtRef.current,
      [],
      forceSet
    )
    if (!res.ok) {
      sonnerToast.error(res.error || "Merge failed — please try again")
      return
    }

    // Merge remote + uploaded into active state without deleting anything
    for (const u of toUpload) remoteMap.set(u.id, u)
    const mergedAccounts = Array.from(remoteMap.values())
    remoteAccountsRef.current = mergedAccounts
    const hydrated = cloudRecordsToTrackerData(mergedAccounts, data.options)
    if (hydrated) {
      setData(hydrated)
      try {
        setActiveLocalItem(STORAGE_KEY, JSON.stringify(hydrated))
      } catch {}
    }
    setMergeCandidates([])
    setMergeModalOpen(false)
    setLastSyncedLabel(formatSyncTime())
    setCloudSyncState("synced")
    sonnerToast.success(`Merged ${toUpload.length} account${toUpload.length === 1 ? "" : "s"} to Supabase. Local backup kept for 30 days.`)
  }

  const handleResolveConflict = async (accountId: string, resolution: "mine" | "theirs") => {
    if (!user?.id) return
    const item = conflicts.find((c) => c.accountId === accountId)
    if (!item) return

    if (resolution === "mine") {
      const agents = getRowAgentNames({
        id: item.localRow.id,
        label: item.localRow.label,
        lines: item.localRow.lines_json,
      }).map((ag) => ({
        account_id: item.localRow.id,
        agent: ag,
        enabled: true,
        updated_at: new Date().toISOString(),
      }))
      const res = await syncAgTrackerChangesToCloud(
        user.id,
        [item.localRow],
        agents,
        baseUpdatedAtRef.current,
        [],
        new Set([accountId])
      )
      if (!res.ok) {
        sonnerToast.error(res.error || "Could not save your version")
        return
      }
      baseUpdatedAtRef.current = { ...baseUpdatedAtRef.current, ...res.updatedTimestamps }
    } else {
      // Use theirs: apply remoteRow to local state
      const r = item.remoteRow
      baseUpdatedAtRef.current = { ...baseUpdatedAtRef.current, [r.id]: r.updated_at }
      setData((prev) => ({
        ...prev,
        trackers: prev.trackers.map((tr) => ({
          ...tr,
          rows: tr.rows.map((row) =>
            row.id === r.id
              ? {
                  ...row,
                  label: r.label,
                  lines: r.lines_json,
                  statusReason: r.status_reason,
                  statusNote: r.status_note,
                  statusNoteUpdatedAt: r.status_note_updated_at || undefined,
                  statusChangedWithoutNote: r.status_changed_without_note,
                  locked: r.locked,
                  disabled: r.disabled,
                  updatedAt: r.updated_at,
                }
              : row
          ),
        })),
      }))
    }

    setConflicts((prev) => prev.filter((c) => c.accountId !== accountId))
    setCloudSyncState("synced")
    setLastSyncedLabel(formatSyncTime())
    sonnerToast.success(resolution === "mine" ? "Kept your version" : "Updated to version from the other site")
  }

  // ============================================================
  // RENDER
  // ============================================================
  if (isLocked) {
    return (
      <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-[#111827] border border-white/15 rounded-2xl p-6 text-center space-y-3">
          <Lock className="h-8 w-8 text-amber-400 mx-auto" />
          <div className="text-sm font-bold text-white">AG Account Tracker is locked</div>
          <p className="text-xs text-slate-400">Unlock your PIN to view or sync your accounts.</p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    )
  }

  const renderStatusModeView = (isFullscreenPhone: boolean) => {
          const allRows = currentTracker.rows || []
          const visibleRows = displayRows || allRows
          const agentSet = new Set<string>()
          for (const row of allRows) {
            for (const ag of getRowAgents(row)) {
              agentSet.add(ag)
            }
          }
          const allAgentsInUse: string[] = []
          if (agentSet.has("Gemini")) {
            allAgentsInUse.push("Gemini")
            agentSet.delete("Gemini")
          }
          if (agentSet.has("Claude")) {
            allAgentsInUse.push("Claude")
            agentSet.delete("Claude")
          }
          for (const ag of agentSet) {
            allAgentsInUse.push(ag)
          }

          const selectedValid =
            statusModeSelectedAgents && statusModeSelectedAgents.length > 0
              ? allAgentsInUse.filter((a) => statusModeSelectedAgents.includes(a))
              : allAgentsInUse
          const visibleAgents = selectedValid.length > 0 ? selectedValid : allAgentsInUse

          const colCount = Math.max(1, visibleAgents.length)
          const allowScroll = visibleRows.length > 10
          const gridCols =
            visibleAgents.length <= 1
              ? "minmax(0, 1fr) minmax(96px, 152px) 40px"
              : `minmax(0, 1fr) repeat(${colCount}, minmax(74px, 136px)) 40px`

          return (
            <div
              role={isFullscreenPhone ? "dialog" : "region"}
              aria-modal={isFullscreenPhone ? true : undefined}
              aria-label="Status Mode"
              className={`ag-status-fullscreen-overlay journal-root journal-theme-${theme}`}
              style={
                isFullscreenPhone
                  ? {
                      position: "fixed",
                      inset: 0,
                      zIndex: 2147483000,
                      width: "100vw",
                      height: "100dvh",
                      backgroundColor: "#0b1120",
                      color: "#f8fafc",
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden",
                      paddingTop: "env(safe-area-inset-top, 0px)",
                      paddingBottom: "env(safe-area-inset-bottom, 0px)",
                      paddingLeft: "env(safe-area-inset-left, 0px)",
                      paddingRight: "env(safe-area-inset-right, 0px)",
                      boxSizing: "border-box",
                    }
                  : {
                      flex: "1 1 auto",
                      minHeight: 0,
                      width: "100%",
                      backgroundColor: "#0b1120",
                      color: "#f8fafc",
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden",
                      boxSizing: "border-box",
                    }
              }
            >
              {/* ONE slim bar (max 44px): Exit (left) | Agent chips (middle) | More ⋯ (right) */}
              <div
                style={{
                  flexShrink: 0,
                  backgroundColor: "#0f172a",
                  borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
                }}
              >
                <div
                  style={{
                    maxWidth: "860px",
                    width: "100%",
                    margin: "0 auto",
                    height: "44px",
                    maxHeight: "44px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    padding: "0 8px",
                    boxSizing: "border-box",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => exitStatusMode(false)}
                    aria-label="Exit Status Mode"
                    style={{
                      height: "34px",
                      padding: isFullscreenPhone ? "0 8px" : "0 10px",
                      borderRadius: "8px",
                      background: "rgba(56, 189, 248, 0.16)",
                      border: "1px solid rgba(56, 189, 248, 0.55)",
                      color: "#bae6fd",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Exit</span>
                  </button>

                  {/* Working Date button (matches normal view's selected tracker day, local date, amber if not today) */}
                  {(() => {
                    const pad = (n: number) => String(n).padStart(2, "0")
                    const nowLocal = new Date(nowTick)
                    const todayYmd = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(nowLocal.getDate())}`
                    const todayDisplay = formatDisplayDateOnly(todayYmd)
                    const rawDay = String(currentTracker?.day || "").split("T")[0]
                    const hasValidDay = /^\d{4}-\d{2}-\d{2}$/.test(rawDay)
                    const isSelectedToday = hasValidDay && rawDay === todayYmd
                    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
                    let shortDateLabel = "Date"
                    let fullDateLabel = currentTracker?.title || "No date"
                    if (hasValidDay) {
                      const [yy, mm, dd] = rawDay.split("-").map(Number)
                      const localDateObj = new Date(yy, mm - 1, dd)
                      const dow = dayNames[localDateObj.getDay()] || ""
                      const activeAppTag = getTrackerTags(currentTracker)[0] || ""
                      shortDateLabel = activeAppTag
                        ? `${pad(mm)}-${pad(dd)} · ${activeAppTag}`
                        : `${dow} ${pad(mm)}-${pad(dd)}`
                      fullDateLabel = activeAppTag
                        ? `${dow} ${pad(mm)}-${pad(dd)}-${yy} · ${activeAppTag}`
                        : `${dow} ${pad(mm)}-${pad(dd)}-${yy}`
                    }
                    const tooltipText = isSelectedToday
                      ? `Working on ${fullDateLabel} (Today). Tap to change day.`
                      : `You are working on ${fullDateLabel}. Today is ${todayDisplay}.`

                    return (
                      <HealthTooltip content={tooltipText}>
                        <button
                          type="button"
                          data-ag-status-date-btn="true"
                          data-not-today={isSelectedToday ? "false" : "true"}
                          onClick={(e) => {
                            e.stopPropagation()
                            setStatusMenu(null)
                            setMoreMenuOpen(false)
                            const rect = e.currentTarget.getBoundingClientRect()
                            setStatusDateMenuOpen((prev) =>
                              prev
                                ? null
                                : {
                                    top: Math.min(rect.bottom + 4, window.innerHeight - 220),
                                    left: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
                                  }
                            )
                          }}
                          aria-label={tooltipText}
                          style={{
                            height: "30px",
                            padding: isFullscreenPhone ? "0 7px" : "0 9px",
                            borderRadius: "8px",
                            background: isSelectedToday
                              ? "rgba(255, 255, 255, 0.06)"
                              : "rgba(245, 158, 11, 0.16)",
                            border: isSelectedToday
                              ? "1px solid rgba(255, 255, 255, 0.16)"
                              : "1px solid rgba(245, 158, 11, 0.55)",
                            color: isSelectedToday ? "#e2e8f0" : "#fcd34d",
                            fontSize: isFullscreenPhone ? "0.7rem" : "0.74rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                            maxWidth: isFullscreenPhone ? "135px" : "240px",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            cursor: "pointer",
                          }}
                        >
                          {!isSelectedToday && (
                            <span
                              aria-hidden="true"
                              style={{
                                width: "6px",
                                height: "6px",
                                borderRadius: "9999px",
                                backgroundColor: "#fbbf24",
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <span className="truncate">{isFullscreenPhone ? shortDateLabel : fullDateLabel}</span>
                          {!isFullscreenPhone && !isSelectedToday && (
                            <span
                              style={{
                                fontSize: "0.62rem",
                                padding: "0 4px",
                                borderRadius: "4px",
                                background: "rgba(245, 158, 11, 0.25)",
                                color: "#fde68a",
                              }}
                            >
                              Not today
                            </span>
                          )}
                        </button>
                      </HealthTooltip>
                    )
                  })()}

                  {/* Middle: Agent toggle chips */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "4px",
                      minWidth: 0,
                      flex: "1 1 auto",
                      overflowX: "auto",
                      overflowY: "hidden",
                    }}
                  >
                    {allAgentsInUse.map((ag) => {
                      const isSelected = visibleAgents.includes(ag)
                      const isGemini = ag === "Gemini"
                      return (
                        <button
                          key={`chip-${ag}`}
                          type="button"
                          onClick={() => toggleStatusModeAgentChip(ag, allAgentsInUse)}
                          aria-pressed={isSelected}
                          aria-label={`Toggle ${ag}`}
                          style={{
                            height: "30px",
                            padding: "0 10px",
                            borderRadius: "9999px",
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                            background: isSelected
                              ? isGemini
                                ? "rgba(59, 130, 246, 0.28)"
                                : "rgba(139, 92, 246, 0.28)"
                              : "rgba(255, 255, 255, 0.04)",
                            border: isSelected
                              ? isGemini
                                ? "1px solid rgba(96, 165, 250, 0.75)"
                                : "1px solid rgba(167, 139, 250, 0.75)"
                              : "1px solid rgba(255, 255, 255, 0.14)",
                            color: isSelected
                              ? isGemini
                                ? "#bfdbfe"
                                : "#ddd6fe"
                              : "#64748b",
                          }}
                        >
                          {ag}
                        </button>
                      )
                    })}
                  </div>

                  {/* Right: Shared More ⋯ button */}
                  <button
                    type="button"
                    onClick={() => {
                      setStatusMenu(null)
                      setMoreMenuOpen((v) => !v)
                    }}
                    aria-expanded={moreMenuOpen}
                    aria-label="More options"
                    style={{
                      height: "34px",
                      padding: "0 10px",
                      borderRadius: "8px",
                      background: moreMenuOpen ? "rgba(56, 189, 248, 0.22)" : "rgba(255, 255, 255, 0.06)",
                      border: moreMenuOpen ? "1px solid rgba(56, 189, 248, 0.65)" : "1px solid rgba(255, 255, 255, 0.16)",
                      color: moreMenuOpen ? "#bae6fd" : "#e2e8f0",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <span>More</span>
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Main status-only area */}
              <div
                style={{
                  flex: "1 1 auto",
                  minHeight: 0,
                  maxWidth: "860px",
                  width: "100%",
                  margin: "0 auto",
                  display: "flex",
                  flexDirection: "column",
                  padding: "6px 8px 8px",
                  boxSizing: "border-box",
                  overflow: "hidden",
                }}
              >
                {allAgentsInUse.length === 0 ? (
                  <div
                    style={{
                      flex: "1 1 auto",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "12px",
                      padding: "20px",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontSize: "1rem", fontWeight: 700, color: "#e2e8f0" }}>
                      Add an AI agent to start tracking statuses
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddAgentToAllAccounts("Gemini")}
                      style={{
                        width: "min(100%, 320px)",
                        minHeight: "48px",
                        padding: "0 18px",
                        borderRadius: "10px",
                        background: "rgba(59, 130, 246, 0.28)",
                        border: "1px solid rgba(96, 165, 250, 0.75)",
                        color: "#eff6ff",
                        fontSize: "0.95rem",
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                        cursor: "pointer",
                      }}
                    >
                      <Plus className="h-5 w-5" />
                      <span>Add Gemini to all accounts</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddAgentToAllAccounts("Claude")}
                      style={{
                        width: "min(100%, 320px)",
                        minHeight: "48px",
                        padding: "0 18px",
                        borderRadius: "10px",
                        background: "rgba(139, 92, 246, 0.24)",
                        border: "1px solid rgba(167, 139, 250, 0.7)",
                        color: "#f5f3ff",
                        fontSize: "0.95rem",
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                        cursor: "pointer",
                      }}
                    >
                      <Plus className="h-5 w-5" />
                      <span>Add Claude to all accounts</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Small agent column header */}
                    <div
                      style={{
                        flexShrink: 0,
                        display: "grid",
                        gridTemplateColumns: gridCols,
                        alignItems: "center",
                        gap: "8px",
                        padding: "2px 10px 5px",
                        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                        marginBottom: "4px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 800,
                          textTransform: "uppercase",
                          letterSpacing: "0.06em",
                          color: "#94a3b8",
                        }}
                      >
                        Account
                      </span>
                      {visibleAgents.map((ag) => (
                        <span
                          key={`hdr-${ag}`}
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: 800,
                            color: ag === "Gemini" ? "#60a5fa" : "#a78bfa",
                            textAlign: "center",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {ag}
                        </span>
                      ))}
                      <span className="sr-only">Note</span>
                    </div>

                    {/* Equal-height rows (<= 10 fit on one phone screen; > 10 scroll) */}
                    <div
                      style={{
                        flex: "1 1 auto",
                        minHeight: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        overflowY: allowScroll ? "auto" : "hidden",
                        overflowX: "hidden",
                      }}
                    >
                      {visibleRows.map((row, idx) => {
                        const actualRIdx = currentTracker.rows.indexOf(row)
                        const effectiveRIdx = actualRIdx >= 0 ? actualRIdx : idx
                        const rowKey = getRowKey(row, effectiveRIdx)
                        const rowAgentSet = new Set(getRowAgents(row))

                        return (
                          <div
                            key={`fs-row-${rowKey}`}
                            style={{
                              flex: allowScroll ? "0 0 auto" : "1 1 0",
                              minHeight: "46px",
                              background: "#111827",
                              border: "1px solid rgba(255, 255, 255, 0.1)",
                              borderRadius: "8px",
                              padding: "3px 10px",
                              display: "grid",
                              gridTemplateColumns: gridCols,
                              alignItems: "center",
                              gap: "8px",
                              boxSizing: "border-box",
                            }}
                          >
                            <span
                              style={{
                                fontWeight: 700,
                                fontSize: "0.94rem",
                                color: "#ffffff",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                minWidth: 0,
                              }}
                            >
                              {row.label}
                            </span>

                            {visibleAgents.map((ag) => {
                              if (!rowAgentSet.has(ag)) {
                                return (
                                  <button
                                    key={`${rowKey}-${ag}-add`}
                                    type="button"
                                    onClick={() => handleAddAgentLine(effectiveRIdx, ag)}
                                    aria-label={`Add ${ag} to ${row.label}`}
                                    title={`Add ${ag} to ${row.label}`}
                                    style={{
                                      width: "100%",
                                      minHeight: "40px",
                                      borderRadius: "7px",
                                      background: "rgba(255, 255, 255, 0.03)",
                                      border: "1px dashed rgba(148, 163, 184, 0.32)",
                                      color: "#94a3b8",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      cursor: "pointer",
                                    }}
                                  >
                                    <Plus className="h-4 w-4" />
                                  </button>
                                )
                              }
                              const agLines = row.lines.filter((l) => l.agent === ag)
                              const latestLine = [...agLines].sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
                              const st = latestLine?.status || ""
                              const badgeInfo = getStatusBadgeInfo(st)

                              return (
                                <button
                                  key={`${rowKey}-${ag}`}
                                  type="button"
                                  className={badgeInfo.className}
                                  style={{
                                    width: "100%",
                                    minHeight: "42px",
                                    padding: "4px 8px",
                                    fontSize: "0.78rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    boxSizing: "border-box",
                                  }}
                                  onClick={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect()
                                    const openUp = rect.bottom + 185 > window.innerHeight
                                    const topPos = openUp
                                      ? Math.max(8, rect.top - 172)
                                      : rect.bottom + 4
                                    const leftPos = Math.max(8, Math.min(rect.left, window.innerWidth - 150))
                                    setStatusMenu({
                                      rIdx: effectiveRIdx,
                                      agentName: ag,
                                      currentStatus: st,
                                      pos: { top: topPos, left: leftPos },
                                    })
                                  }}
                                  title={`Change ${row.label} ${ag} status`}
                                >
                                  {badgeInfo.label}
                                </button>
                              )
                            })}

                            {/* Per-account notes icon (38px square, 44px tap area, dot when note or reason exists) */}
                            {(() => {
                              const hasNoteOrReason = Boolean(
                                (row.note && row.note.trim()) ||
                                  (row.statusReason && row.statusReason.trim()) ||
                                  (row.statusNote && row.statusNote.trim()) ||
                                  row.lines.some(
                                    (l) =>
                                      (l.statusReason && l.statusReason.trim()) ||
                                      (l.statusNote && l.statusNote.trim())
                                  )
                              )
                              return (
                                <HealthTooltip
                                  content={
                                    hasNoteOrReason
                                      ? `Edit note or reason for ${row.label}`
                                      : `Add note or reason for ${row.label}`
                                  }
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      openAccountNoteEditor(effectiveRIdx, rowKey, row, e.currentTarget)
                                    }}
                                    aria-label={
                                      hasNoteOrReason
                                        ? `Edit note for ${row.label}`
                                        : `Add note for ${row.label}`
                                    }
                                    data-ag-status-note-btn={row.id}
                                    style={{
                                      position: "relative",
                                      width: "38px",
                                      height: "38px",
                                      minWidth: "38px",
                                      minHeight: "38px",
                                      margin: "-3px -2px",
                                      padding: "3px",
                                      borderRadius: "8px",
                                      background:
                                        accountNoteEditor?.rowKey === rowKey
                                          ? "rgba(56, 189, 248, 0.2)"
                                          : "rgba(255, 255, 255, 0.04)",
                                      border:
                                        accountNoteEditor?.rowKey === rowKey
                                          ? "1px solid rgba(56, 189, 248, 0.7)"
                                          : "1px solid rgba(255, 255, 255, 0.12)",
                                      color: hasNoteOrReason ? "#fbbf24" : "#94a3b8",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      cursor: "pointer",
                                      boxSizing: "content-box",
                                    }}
                                  >
                                    <StickyNote className="h-4 w-4" />
                                    {hasNoteOrReason && (
                                      <span
                                        aria-hidden="true"
                                        data-ag-note-dot={row.id}
                                        style={{
                                          position: "absolute",
                                          top: "6px",
                                          right: "6px",
                                          width: "7px",
                                          height: "7px",
                                          borderRadius: "9999px",
                                          backgroundColor: "#fbbf24",
                                          boxShadow: "0 0 0 1.5px #111827",
                                        }}
                                      />
                                    )}
                                  </button>
                                </HealthTooltip>
                              )
                            })()}
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )
  }

  return (
    <>
      {/* Centered Dialog Backdrop Container */}
      <div
        className="ag-tracker-backdrop"
        onClick={handleImmediateClose}
        role="dialog"
        aria-modal="true"
        aria-label="AG Account Tracker"
      >
        {/* Hidden File Input for JSON Restore */}
        <input type="file" ref={fileInputRef} onChange={handleImportJson} accept=".json,application/json" style={{ display: "none" }} />

        {/* Centered Dialog Container */}
        <div
          className={`ag-tracker-dialog journal-theme-${theme}`}
          onClick={(e) => e.stopPropagation()}
          style={{ width: "min(98vw, 1400px)", height: "96vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
        >
          {/* TOAST NOTIFICATION */}
          {toast && (
            <div className="ag-toast-container">
              <span>{toast.message}</span>
              <button type="button" className="ag-toast-btn" onClick={() => handleQuickLogStarted(toast.account)}>Log started</button>
              <button type="button" className="ag-tracker-btn-icon" onClick={() => setToast(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {statusModeOpen && !isPhoneViewport ? (
            renderStatusModeView(false)
          ) : (
            <>
          {/* ══════════════════════════════════════════════════
              PC AT-A-GLANCE TOOLBAR (>= 768px) + PHONE COMPACT SELECTOR
          ══════════════════════════════════════════════════ */}
          <div
            data-ag-toolbar-row="true"
            className="hidden md:flex items-center flex-wrap gap-1.5 px-2.5 py-1.5 bg-[#0f172a] border-b border-white/10 text-xs shrink-0"
          >
            {toolbarConfig.selector && (() => {
              const pad = (n: number) => String(n).padStart(2, "0")
              const nowLocal = new Date(nowTick)
              const todayYmd = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(nowLocal.getDate())}`
              const rawDay = String(currentTracker?.day || "").split("T")[0]
              const isSelectedToday = /^\d{4}-\d{2}-\d{2}$/.test(rawDay) && rawDay === todayYmd
              const tags = currentTracker ? getTrackerTags(currentTracker) : []
              const labelText = `${currentTracker?.day ? formatDisplayDateOnly(currentTracker.day) : "No Date"}${tags.length ? ` · ${tags.join(", ")}` : ""}`
              return (
                <button
                  type="button"
                  data-ag-tracker-selector="desktop"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    setStatusDateSearch("")
                    setStatusDateMenuOpen((prev) =>
                      prev
                        ? null
                        : {
                            top: Math.min(rect.bottom + 4, window.innerHeight - 300),
                            left: Math.max(8, Math.min(rect.left, window.innerWidth - 280)),
                          }
                    )
                  }}
                  title="Switch tracker, create new, or duplicate"
                  className={`h-8 px-2.5 rounded-lg border font-bold inline-flex items-center gap-1.5 max-w-[260px] cursor-pointer ${
                    isSelectedToday
                      ? "bg-[#1e293b] border-white/15 text-slate-100"
                      : "bg-amber-500/15 border-amber-400/50 text-amber-200"
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{labelText}</span>
                  {isSelectedToday && (
                    <span className="px-1 py-0 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold shrink-0">
                      Today
                    </span>
                  )}
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              )
            })()}

            {toolbarConfig.newBtn && (
              <button
                type="button"
                onClick={() =>
                  setTrackerDialog({
                    mode: "new",
                    day: getLocalDateStr(),
                    appName: "",
                    appTags: [],
                  })
                }
                className="h-8 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/40 text-emerald-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                title="Create a new tracker"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            )}

            {toolbarConfig.editBtn && currentTracker && (
              <button
                type="button"
                onClick={() =>
                  setTrackerDialog({
                    mode: "edit",
                    day: String(currentTracker.day || getLocalDateStr()).split("T")[0],
                    appName: currentTracker.appName || "",
                    appTags: getTrackerTags(currentTracker),
                  })
                }
                aria-label="Edit tracker"
                title="Edit / rename current tracker and associated apps"
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-200 inline-flex items-center justify-center cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}

            {toolbarConfig.deleteBtn && currentTracker && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Delete tracker "${currentTracker.title}"?`)) {
                    handleDeleteDays([currentTracker.id])
                  }
                }}
                aria-label="Delete tracker"
                title="Delete current tracker"
                className="h-8 w-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}

            {toolbarConfig.filter && (
              <select
                aria-label="Filter trackers by app"
                value={trackerAppFilter}
                onChange={(e) => setTrackerAppFilter(e.target.value)}
                className="h-8 px-2 rounded-lg bg-[#0f172a] border border-white/15 text-slate-200 text-xs"
              >
                <option value="ALL">App: All</option>
                {allTrackerAppNames.map((n) => (
                  <option key={`tf-${n}`} value={n}>
                    App: {n}
                  </option>
                ))}
              </select>
            )}

            {toolbarConfig.sort && (
              <select
                aria-label="Sort accounts"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
                className="h-8 px-2 rounded-lg bg-[#0f172a] border border-white/15 text-slate-200 text-xs"
              >
                <option value="manual">Sort: Manual</option>
                <option value="used-oldest">Sort: Oldest</option>
                <option value="used-newest">Sort: Newest</option>
                <option value="next-soonest">Sort: Soonest</option>
              </select>
            )}

            {toolbarConfig.usedToday && (
              <span className="ml-auto px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] text-slate-300 whitespace-nowrap">
                Used today: <strong className="text-sky-300">{todayStripData.usedTodayCount}</strong>
              </span>
            )}
          </div>

          {/* ══════════════════════════════════════════════════
              CLEAN 3-ITEM TOP BAR (Phone & Desktop): Status | + Add account | More ⋯
          ══════════════════════════════════════════════════ */}
          <header
            className="ag-tracker-header sticky top-0 z-20 md:min-h-[50px] md:px-2.5 md:py-1.5 md:flex md:items-center md:flex-nowrap md:gap-2 bg-[#0b1120] border-b border-white/10 shrink-0 box-border overflow-hidden"
          >
            {/* Mobile-only flexible Tracker Date Selector (column 1 on phone, hidden on desktop) */}
            {(() => {
              const pad = (n: number) => String(n).padStart(2, "0")
              const nowLocal = new Date(nowTick)
              const todayYmd = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(nowLocal.getDate())}`
              const rawDay = String(currentTracker?.day || "").split("T")[0]
              const isSelectedToday = /^\d{4}-\d{2}-\d{2}$/.test(rawDay) && rawDay === todayYmd
              const tags = currentTracker ? getTrackerTags(currentTracker) : []
              const shortDay = /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? `${rawDay.slice(5, 7)}-${rawDay.slice(8, 10)}` : "Date"
              const shortLabel = tags[0] ? `${shortDay} · ${tags[0]}` : shortDay
              const fullLabel = `${currentTracker?.day ? formatDisplayDateOnly(currentTracker.day) : "No Date"}${tags.length ? ` · ${tags.join(", ")}` : ""}`
              const tooltipText = isSelectedToday
                ? `Choose tracker — ${fullLabel} (Today).`
                : `Choose tracker — You are working on ${fullLabel}. Today is ${formatDisplayDateOnly(todayYmd)}.`

              return (
                <span className="ag-phone-selector-slot md:hidden block min-w-0 w-full">
                  <HealthTooltip content={tooltipText}>
                    <button
                      type="button"
                      data-ag-tracker-selector="mobile"
                      data-not-today={isSelectedToday ? "false" : "true"}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect()
                        setStatusDateSearch("")
                        setStatusDateMenuOpen((prev) =>
                          prev
                            ? null
                            : {
                                top: Math.min(rect.bottom + 4, window.innerHeight - 300),
                                left: Math.max(8, Math.min(rect.left, window.innerWidth - 280)),
                              }
                        )
                      }}
                      aria-label={`Choose tracker: ${fullLabel}`}
                      className={`ag-phone-btn-selector w-full min-w-0 h-9 px-2 rounded-[10px] border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        isSelectedToday
                          ? "bg-[#1e293b] border-white/15 text-slate-100"
                          : "bg-amber-500/15 border-amber-400/50 text-amber-200"
                      }`}
                    >
                      {!isSelectedToday ? (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0"
                        />
                      ) : (
                        <Calendar className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                      )}
                      <span className="truncate flex-1 min-w-0 text-left">{shortLabel}</span>
                      <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
                    </button>
                  </HealthTooltip>
                </span>
              )
            })()}

            <button
              type="button"
              onClick={enterStatusMode}
              title="Status Mode"
              aria-label="Status Mode"
              className="ag-phone-btn-status h-9 md:h-10 min-w-[40px] px-2.5 md:px-4 md:flex-1 md:max-w-[240px] rounded-[10px] bg-gradient-to-br from-sky-500/30 to-blue-500/25 border border-sky-400/70 text-sky-100 text-xs md:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Activity className="h-4 w-4 text-sky-300 shrink-0" />
              <span className="ag-phone-status-label">Status</span>
            </button>

            <button
              type="button"
              onClick={handleAddAccountRow}
              title="Add account"
              aria-label="Add account"
              className="ag-phone-btn-add h-10 w-10 md:w-auto md:px-3 md:ml-auto rounded-[10px] bg-white/[0.06] border border-white/15 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="hidden md:inline">Add account</span>
            </button>

            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-expanded={moreMenuOpen}
              aria-label="More"
              title="More"
              className={`ag-phone-btn-more h-10 w-10 md:w-auto md:px-3 rounded-[10px] border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                moreMenuOpen
                  ? "bg-sky-500/20 border-sky-400/65 text-sky-200"
                  : "bg-white/[0.06] border-white/15 text-slate-100"
              }`}
            >
              <span className="hidden md:inline">More</span>
              <MoreHorizontal className="h-4 w-4 shrink-0" />
            </button>
          </header>

          {/* ══════════════════════════════════════════════════
              PC TABLE: 26px header + 16 compact sub-rows
              (Strictly active at 768px and wider)
          ══════════════════════════════════════════════════ */}
          <div ref={pcTableWrapRef} className="ag-tracker-pc-table-wrap ag-tracker-pc-only" style={{ flex: "1 1 auto", overflowY: "auto", overflowX: "auto", minHeight: 0, backgroundColor: "#0b1120" }}>
            <table className="ag-tracker-table" style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
              {/* Sticky Column Headers (26px) */}
              <thead>
                <tr style={{ position: "sticky", top: 0, zIndex: 12, background: "#0b1120", height: "26px" }}>
                  <th className="ag-tracker-th" style={{ width: "150px", minWidth: "150px", maxWidth: "150px", fontSize: "0.75rem", padding: "2px 6px" }}>Row</th>
                  <th className="ag-tracker-th" style={{ width: "70px", minWidth: "70px", maxWidth: "70px", fontSize: "0.75rem", padding: "2px 6px" }}>Agent</th>
                  <th className="ag-tracker-th" style={{ width: "90px", minWidth: "90px", maxWidth: "90px", fontSize: "0.75rem", padding: "2px 6px" }}>Status</th>
                  <th className="ag-tracker-th" style={{ width: "220px", minWidth: "220px", maxWidth: "220px", fontSize: "0.75rem", padding: "2px 6px" }}>Used On</th>
                  <th className="ag-tracker-th" style={{ width: "270px", minWidth: "270px", maxWidth: "270px", fontSize: "0.75rem", padding: "2px 6px" }}>Next Available</th>
                  <th className="ag-tracker-th" style={{ width: "110px", minWidth: "110px", maxWidth: "110px", fontSize: "0.75rem", padding: "2px 6px" }}>Action</th>
                </tr>
              </thead>

              {/* 16 Compact Sub-Rows (8 accounts × 2 agents, 28-30px each) */}
              <tbody>
                {displayRows.map((row, rIdx) => {
                  const actualRIdx = currentTracker.rows.indexOf(row)
                  return renderCompactAccountRows(row, rIdx, actualRIdx >= 0 ? actualRIdx : rIdx)
                })}
              </tbody>
            </table>
          </div>

          {/* ══════════════════════════════════════════════════
              PHONE ACCOUNT CARDS (< 768px, no horizontal scroll)
          ══════════════════════════════════════════════════ */}
          <div
            ref={mobileCardsRef}
            className="ag-tracker-mobile-cards ag-tracker-mobile-only"
            style={{
              flex: "1 1 auto",
              overflowY: "auto",
              overflowX: "hidden",
              minHeight: 0,
              padding: "8px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              backgroundColor: "#0b1120",
            }}
          >
            {displayRows.map((row, rIdx) => {
              const actualRIdx = currentTracker.rows.indexOf(row)
              const effectiveRIdx = actualRIdx >= 0 ? actualRIdx : rIdx
              const rowKey = getRowKey(row, effectiveRIdx)
              const isExpanded = Boolean(expandedRows[rowKey])
              const latestUsedOn = getAccountLatestUsedOn(row.label, row)

              const geminiLines = row.lines.filter((l) => l.agent === "Gemini")
              const claudeLines = row.lines.filter((l) => l.agent === "Claude")
              const geminiLatest = geminiLines.sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
              const claudeLatest = claudeLines.sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
              const geminiUsedToday = geminiLatest && isToday(geminiLatest.usedOn)
              const claudeUsedToday = claudeLatest && isToday(claudeLatest.usedOn)
              const geminiDone = geminiLatest && geminiLatest.status === "Done"
              const claudeDone = claudeLatest && claudeLatest.status === "Done"
              let finishTag = ""
              if (geminiUsedToday && !claudeUsedToday && !claudeDone) finishTag = "Claude"
              else if (claudeUsedToday && !geminiUsedToday && !geminiDone) finishTag = "Gemini"

              const isNextAccount = todayStripData.nextAccount === row.label
              const usedToday = row.lines.some((l) => l.usedOn && isToday(l.usedOn))
              const agents = getRowAgents(row)

              return (
                <div
                  key={`mobile-card-${rowKey}`}
                  className={`ag-mobile-account-card ${usedToday ? "used-today-card" : ""}`}
                  style={{
                    background: "#111827",
                    border: usedToday ? "1px solid #3b82f6" : "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: "8px",
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    boxSizing: "border-box",
                    width: "100%",
                  }}
                >
                  {/* Header line: account name, Last: MM-DD h:mmA, tags, and 44px chevron */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", minWidth: 0, flex: 1 }}>
                      <span style={{ fontWeight: 700, fontSize: "1rem", color: "#ffffff" }}>
                        {row.label}
                      </span>
                      <span style={{ fontSize: "0.75rem", color: latestUsedOn ? (isToday(latestUsedOn) ? "#60a5fa" : "#9ca3af") : "#6b7280" }}>
                        {latestUsedOn ? `Last: ${formatCompact(latestUsedOn)}` : "Never used"}
                      </span>
                      {finishTag && (
                        <span style={{ fontSize: "0.65rem", padding: "1px 5px", background: "rgba(245, 158, 11, 0.2)", color: "#fcd34d", borderRadius: "3px" }}>
                          Finish {finishTag}
                        </span>
                      )}
                      {isNextAccount && (
                        <span style={{ fontSize: "0.65rem", padding: "1px 5px", background: "rgba(16, 185, 129, 0.2)", color: "#6ee7b7", borderRadius: "3px" }}>
                          Next
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "2px", flexShrink: 0 }}>
                      <HealthTooltip
                        content={
                          row.note && row.note.trim()
                            ? `Edit note for ${row.label}`
                            : `Add note for ${row.label}`
                        }
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            openAccountNoteEditor(actualRIdx, rowKey, row, e.currentTarget)
                          }}
                          aria-label={
                            row.note && row.note.trim()
                              ? `Edit note for ${row.label}`
                              : `Add note for ${row.label}`
                          }
                          style={{
                            position: "relative",
                            width: "44px",
                            height: "44px",
                            minWidth: "44px",
                            minHeight: "44px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "transparent",
                            border: "none",
                            color: row.note && row.note.trim() ? "#fbbf24" : "#9ca3af",
                            cursor: "pointer",
                          }}
                        >
                          <StickyNote className="h-4 w-4" />
                          {row.note && row.note.trim() && (
                            <span
                              aria-hidden="true"
                              style={{
                                position: "absolute",
                                top: "10px",
                                right: "10px",
                                width: "7px",
                                height: "7px",
                                borderRadius: "9999px",
                                backgroundColor: "#fbbf24",
                                boxShadow: "0 0 0 1.5px #111827",
                              }}
                            />
                          )}
                        </button>
                      </HealthTooltip>
                      <button
                        type="button"
                        onClick={() => toggleRowExpand(rowKey)}
                        style={{
                          width: "44px",
                          height: "44px",
                          minWidth: "44px",
                          minHeight: "44px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "transparent",
                          border: "none",
                          color: "#9ca3af",
                          cursor: "pointer",
                        }}
                        title={isExpanded ? "Collapse row editor" : "Expand row editor"}
                      >
                        {isExpanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>

                  {/* Account Note under account name (max 3 lines with Show more/less, or full when expanded) */}
                  {row.note && row.note.trim() && (() => {
                    const noteText = row.note.trim()
                    const isNoteExpanded = isExpanded || expandedAccountNoteKeys.has(rowKey)
                    const isLongNote = noteText.length > 120 || noteText.split("\n").length > 3
                    return (
                      <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                        <button
                          type="button"
                          onClick={(e) => openAccountNoteEditor(actualRIdx, rowKey, row, e.currentTarget)}
                          aria-label={`Edit note for ${row.label}`}
                          style={{
                            width: "100%",
                            textAlign: "left",
                            fontSize: "0.78rem",
                            lineHeight: 1.4,
                            color: "#fde68a",
                            background: "rgba(251, 191, 36, 0.08)",
                            border: "1px solid rgba(251, 191, 36, 0.22)",
                            borderRadius: "6px",
                            padding: "6px 8px",
                            cursor: "pointer",
                            wordBreak: "break-word",
                          }}
                        >
                          <span className={isNoteExpanded ? "whitespace-pre-wrap" : "line-clamp-3 whitespace-pre-wrap"}>
                            {noteText}
                          </span>
                        </button>
                        {!isExpanded && isLongNote && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedAccountNoteKeys((prev) => {
                                const next = new Set(prev)
                                if (next.has(rowKey)) next.delete(rowKey)
                                else next.add(rowKey)
                                return next
                              })
                            }
                            style={{
                              alignSelf: "flex-start",
                              fontSize: "0.72rem",
                              fontWeight: 600,
                              color: "#38bdf8",
                              background: "transparent",
                              border: "none",
                              padding: "0 2px",
                              cursor: "pointer",
                            }}
                          >
                            {isNoteExpanded ? "Show less" : "Show more"}
                          </button>
                        )}
                      </div>
                    )
                  })()}

                  {/* Dynamic agent rows */}
                  {agents.length === 0 ? (
                    <div
                      style={{
                        padding: "8px",
                        background: "rgba(255, 255, 255, 0.03)",
                        borderRadius: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        fontSize: "0.75rem",
                        color: "#9ca3af",
                      }}
                    >
                      <span>No agents on this account</span>
                      <button
                        type="button"
                        className="ag-tracker-btn"
                        style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                        onClick={() => toggleRowExpand(rowKey)}
                        title="Expand row to add an agent"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add agent
                      </button>
                    </div>
                  ) : agents.map((ag) => {
                    const agLines = row.lines.filter((l) => l.agent === ag)
                    const latestLine = agLines.sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
                    const st = latestLine?.status || ""
                    const usedOn = latestLine?.usedOn || ""
                    const nextAvail = latestLine?.nextAvailable || ""
                    const prevLine = getPrevAgentData(row.label, ag)

                    const uChip = usedOn ? dayChip(usedOn) : ""
                    const rChip = nextAvail ? readyChip(nextAvail) : null

                    return (
                      <div
                        key={ag}
                        style={{
                          padding: "6px 8px",
                          background: "rgba(255, 255, 255, 0.03)",
                          borderRadius: "6px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "4px",
                        }}
                      >
                        {/* Line 1: agent | status badge (tap = status menu) | ▶ ✓ (36px) */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <span
                              style={{
                                fontSize: "0.875rem",
                                fontWeight: 700,
                                color: ag === "Gemini" ? "#60a5fa" : "#a78bfa",
                                width: "55px",
                              }}
                            >
                              {ag}
                            </span>

                            {(() => {
                              const badgeInfo = getStatusBadgeInfo(st)
                              return (
                                <button
                                  type="button"
                                  className={badgeInfo.className}
                                  style={{ fontSize: "0.75rem", padding: "2px 8px", minWidth: "60px", cursor: "pointer" }}
                                  onClick={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect()
                                    setStatusMenu({
                                      rIdx: effectiveRIdx,
                                      agentName: ag,
                                      currentStatus: st,
                                      pos: { top: rect.bottom + 2, left: Math.max(8, Math.min(rect.left, window.innerWidth - 180)) },
                                    })
                                  }}
                                  title="Click to change status"
                                >
                                  {badgeInfo.label}
                                </button>
                              )
                            })()}
                          </div>

                          {/* Action buttons (36px) */}
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <button
                              type="button"
                              className="ag-tracker-btn ag-btn-action ag-btn-action-start"
                              style={{ width: "36px", height: "36px", minWidth: "36px", minHeight: "36px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
                              onClick={() => handleStartAgent(effectiveRIdx, ag)}
                              title="Start using this agent"
                            >
                              <Play className="h-4 w-4 fill-current" />
                            </button>
                            <button
                              type="button"
                              className="ag-tracker-btn ag-btn-action ag-btn-action-done"
                              style={{ width: "36px", height: "36px", minWidth: "36px", minHeight: "36px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
                              onClick={() => handleDoneAgent(effectiveRIdx, ag)}
                              title="Mark done / out of tokens"
                            >
                              <CheckCircle className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              className="ag-tracker-btn ag-tracker-btn-danger"
                              style={{ width: "36px", height: "36px", minWidth: "36px", minHeight: "36px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
                              onClick={() => handleRemoveAgentFromRow(effectiveRIdx, ag)}
                              title={`Remove ${ag} from ${row.label}`}
                              aria-label={`Remove ${ag} from ${row.label}`}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* Line 2 (dim, 12px): "Used 11-20 4:29P [day chip] · Next 11-21 4:29P [ready chip]" */}
                        <div style={{ fontSize: "0.75rem", color: "#9ca3af", display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                          <span>Used</span>
                          <span
                            style={{
                              color: usedOn ? "#60a5fa" : "#6b7280",
                              cursor: "pointer",
                              textDecoration: usedOn ? "underline" : "none",
                              textUnderlineOffset: "2px",
                            }}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect()
                              handleEditDate(effectiveRIdx, ag, "usedOn", rect)
                            }}
                            title="Tap to edit timestamp"
                          >
                            {usedOn ? formatCompact(usedOn) : "—"}
                          </span>
                          {uChip && <span className="ag-day-chip" style={{ fontSize: "0.65rem", padding: "0 3px" }}>{uChip}</span>}

                          <span style={{ color: "#4b5563" }}>·</span>

                          <span>Next</span>
                          <span
                            style={{
                              color: nextAvail ? "#a78bfa" : "#6b7280",
                              cursor: "pointer",
                              textDecoration: nextAvail ? "underline" : "none",
                              textUnderlineOffset: "2px",
                            }}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect()
                              handleEditDate(effectiveRIdx, ag, "nextAvailable", rect)
                            }}
                            title="Tap to edit timestamp"
                          >
                            {nextAvail ? formatCompact(nextAvail) : "—"}
                          </span>
                          {rChip && rChip.label && (
                            <span className={`ag-ready-chip ${rChip.cls}`} style={{ fontSize: "0.65rem", padding: "0 3px" }}>
                              {rChip.label}
                            </span>
                          )}
                        </div>

                        {/* Line 3 (if Prev value exists): "Prev: ✕ 11-19 6:46P" */}
                        {prevLine && (prevLine.status || prevLine.usedOn) && (
                          <div style={{ fontSize: "0.75rem", color: "#6b7280", display: "flex", alignItems: "center", gap: "4px" }}>
                            <span>Prev:</span>
                            <span style={{ color: prevLine.status === "Done" ? "#ef4444" : prevLine.status === "Low" ? "#f59e0b" : "#10b981" }}>
                              {getPrevStatusIcon(prevLine.status)}
                            </span>
                            <span>{prevLine.usedOn ? formatCompact(prevLine.usedOn) : "—"}</span>
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {/* Expanded editor inside card */}
                  {editingNoteRowId === row.id && (
                    <div style={{ marginTop: "8px" }}>
                      <AgStatusNoteEditor
                        accountLabel={row.label}
                        reason={row.statusReason || ""}
                        note={row.statusNote || ""}
                        updatedAt={row.statusNoteUpdatedAt}
                        onChange={(next) => handleUpdateRowStatusNote(actualRIdx, next)}
                        onClose={() => setEditingNoteRowId(null)}
                      />
                    </div>
                  )}

        {isExpanded && (
                    <div style={{ marginTop: "4px", borderTop: "1px solid rgba(255, 255, 255, 0.1)", paddingTop: "8px" }}>
                      <ExpandedRowSection
                        row={row}
                        rIdx={effectiveRIdx}
                        customAgents={customAgents}
                        googleAccountOptions={googleAccountOptions}
                        onAddLine={handleAddLine}
                        onAddAgentLine={handleAddAgentLine}
                        onDeleteLine={handleDeleteLine}
                        onUpdateLine={handleUpdateLine}
                        onUsedOnChoice={handleUsedOnChoice}
                        onNextAvailableChoice={handleNextAvailableChoice}
                        onLabelChange={(ri, label) =>
                          updateCurrentTracker((tr) => {
                            const newRows = [...tr.rows]
                            newRows[ri] = { ...newRows[ri], label }
                            return { ...tr, rows: newRows }
                          })
                        }
                        onCollapse={() => toggleRowExpand(rowKey)}
                onDeleteAccount={handleDeleteAccountRow}
                        onCustomAgentsChange={(agents) => setCustomAgents(agents)}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>

            </>
          )}

          {/* ══════════════════════════════════════════════════
              TRACKER NOTES PANEL (Docked at bottom)
              Collapsed by default to a one-line preview.
              Includes "+ Today" button and Full Screen.
          ══════════════════════════════════════════════════ */}
          <div className="ag-notes-panel ag-status-mode-hide-mobile" style={{ flexShrink: 0, borderTop: "1px solid var(--border, rgba(255,255,255,0.12))", background: "var(--card, #1a1a1a)" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 0.75rem",
                height: "28px",
                cursor: "pointer",
              }}
              onClick={() => setNotesExpanded(!notesExpanded)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: "0.8125rem", fontWeight: 700, whiteSpace: "nowrap" }}>Tracker Notes</span>
                {!notesExpanded && (
                  <span
                    style={{
                      fontSize: "0.75rem",
                      color: "var(--muted-foreground, #9ca3af)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      maxWidth: "500px",
                    }}
                  >
                    {currentTracker.trackerNotes
                      ? currentTracker.trackerNotes.split("\n")[0]
                      : "No notes yet. Click to expand or add notes..."}
                  </span>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexShrink: 0 }}>
                {/* + Today Button */}
                <button
                  type="button"
                  className="ag-tracker-btn"
                  style={{ padding: "0.1rem 0.45rem", fontSize: "0.7rem", height: "22px" }}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleAppendTodayToNotes()
                  }}
                  title="Append today's date heading (MM-DD-YYYY:) and focus editor"
                >
                  <Calendar className="h-3 w-3 text-blue-400" />
                  <span>+ Today</span>
                </button>

                {/* Full Screen Button */}
                <button
                  type="button"
                  className="ag-tracker-btn"
                  style={{ padding: "0.1rem 0.45rem", fontSize: "0.7rem", height: "22px" }}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleOpenFullScreenTrackerNotes()
                  }}
                  title="Open full screen notes editor"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Full Screen</span>
                </button>

                {/* Chevron */}
                <div style={{ padding: "2px" }}>
                  {notesExpanded ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
                </div>
              </div>
            </div>

            {notesExpanded && (
              <div style={{ padding: "0.25rem 0.75rem 0.5rem" }}>
                <textarea
                  ref={notesTextareaRef}
                  className="ag-tracker-bottom-notes-textarea"
                  style={{ width: "100%", height: "80px", fontSize: "0.8125rem", resize: "vertical" }}
                  placeholder="General notes for this tracker... (Use '+ Today' to add a dated entry)"
                  value={currentTracker.trackerNotes}
                  onChange={(e) => updateCurrentTracker((tr) => ({ ...tr, trackerNotes: e.target.value }))}
                />
              </div>
            )}
          </div>

          {/* PRINT ONLY CLEAN AREA (No per-line Notes) */}
          <div className="ag-tracker-print-area" style={{ display: "none" }}>
            <div className="ag-tracker-print-header">
              <span className="ag-tracker-print-title">AG Account Tracker</span>
              <span className="ag-tracker-print-appname">App Name: {currentTracker.appName || "_______________________"}</span>
            </div>
            <table className="ag-tracker-print-table">
              <thead>
                <tr>
                  <th className="ag-tracker-print-th" style={{ width: "15%" }}>Row</th>
                  <th className="ag-tracker-print-th" style={{ width: "12%" }}>Agent</th>
                  <th className="ag-tracker-print-th" style={{ width: "23%" }}>Google Account</th>
                  <th className="ag-tracker-print-th" style={{ width: "25%" }}>Used On / Status</th>
                  <th className="ag-tracker-print-th" style={{ width: "25%" }}>Next Available</th>
                </tr>
              </thead>
              <tbody>
                {currentTracker.rows.map((row) =>
                  row.lines.map((line, lIdx) => (
                    <tr key={line.id}>
                      {lIdx === 0 && (
                        <td className="ag-tracker-print-td" rowSpan={row.lines.length} style={{ fontWeight: "bold", verticalAlign: "middle" }}>
                          {row.label}
                        </td>
                      )}
                      <td className="ag-tracker-print-td">{line.agent || "—"}</td>
                      <td className="ag-tracker-print-td">{line.googleAccount || "—"}</td>
                      <td className="ag-tracker-print-td">
                        {formatDisplayDateTime(line.usedOn) || "—"}{" "}
                        {line.status && `[${line.status}]`}{" "}
                        {line.usedOn && dayChip(line.usedOn) ? `(${dayChip(line.usedOn)})` : ""}
                      </td>
                      <td className="ag-tracker-print-td">
                        {formatDisplayDateTime(line.nextAvailable) || "—"}{" "}
                        {line.nextAvailable && readyChip(line.nextAvailable).label !== "—" ? `[${readyChip(line.nextAvailable).label}]` : ""}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {currentTracker.trackerNotes && (
              <div className="ag-tracker-print-notes-section">
                <div className="ag-tracker-print-notes-title">Tracker Notes:</div>
                <div className="ag-tracker-print-notes-text">{currentTracker.trackerNotes}</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Phone-Only Full-Screen Status Mode Portal (< 768px) */}
      {statusModeOpen && isPhoneViewport && typeof document !== "undefined" && createPortal(
        renderStatusModeView(true),
        document.body
      )}

      {/* Shared More ⋯ Menu Portal (bottom sheet on phone, popover on desktop; works from both Normal View & Status Mode) */}
      {moreMenuOpen && typeof document !== "undefined" && createPortal(
        <div
          className={`ag-more-menu-backdrop journal-root journal-theme-${theme}`}
          onClick={() => setMoreMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="AG Tracker More Menu"
        >
          <div className="ag-more-menu-sheet" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "8px" }}>
              <span style={{ fontSize: "0.95rem", fontWeight: 800, color: "#f8fafc" }}>More Controls</span>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                aria-label="Close More menu"
                style={{
                  minWidth: "36px",
                  minHeight: "36px",
                  borderRadius: "8px",
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  color: "#e2e8f0",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* a. AGENTS */}
            <section style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                Agents
              </div>
              <AgBulkAgentsBar
                rows={currentTracker.rows}
                previousAgentsByRowId={previousAgentsByRowId}
                canUndoBulk={Boolean(lastBulkUndoRows)}
                onConfirmBulkPlan={(plan, excluded) => {
                  handleConfirmBulkAgentPlan(plan, excluded)
                  setMoreMenuOpen(false)
                }}
                onUndoLastBulk={() => {
                  handleUndoLastBulkAgentChange()
                  setMoreMenuOpen(false)
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  if (statusModeOpen) exitStatusMode(false)
                  setAgentsModalOpen(true)
                }}
                style={{
                  minHeight: "42px",
                  padding: "0 12px",
                  borderRadius: "8px",
                  background: "rgba(139, 92, 246, 0.14)",
                  border: "1px solid rgba(139, 92, 246, 0.4)",
                  color: "#ddd6fe",
                  fontSize: "0.84rem",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  cursor: "pointer",
                }}
              >
                <Bot className="h-4 w-4 text-violet-400" />
                <span>Manage Agents</span>
              </button>
            </section>

            {/* b. VIEW */}
            <section style={{ display: "flex", flexDirection: "column", gap: "8px", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "10px" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                View
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", color: "#cbd5e1" }}>
                  <span>Filter</span>
                  <select
                    className="ag-tracker-select"
                    style={{ height: "40px", fontSize: "0.82rem", padding: "0 8px" }}
                    value={dayFilter}
                    onChange={(e) => setDayFilter(e.target.value)}
                  >
                    <option value="all">All accounts</option>
                    <option value="used-today">Used today</option>
                    <option value="not-used-today">Not used today</option>
                    <option value="finish-today">Finish today</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", color: "#cbd5e1" }}>
                  <span>Sort</span>
                  <select
                    className="ag-tracker-select"
                    style={{ height: "40px", fontSize: "0.82rem", padding: "0 8px" }}
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value)}
                  >
                    <option value="manual">Manual</option>
                    <option value="used-oldest">Oldest</option>
                    <option value="used-newest">Newest</option>
                    <option value="next-soonest">Soonest</option>
                  </select>
                </label>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "8px 10px", borderRadius: "8px", background: "rgba(255,255,255,0.04)", fontSize: "0.8rem", color: "#cbd5e1" }}>
                <span>
                  Used today: <strong style={{ color: "#93c5fd" }}>{todayStripData.usedTodayCount}</strong>
                  {todayStripData.nextAccount ? ` · Next: ${todayStripData.nextAccount}` : " · All used"}
                </span>
                {!statusModeOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleExpandAll()
                      setMoreMenuOpen(false)
                    }}
                    style={{
                      padding: "4px 8px",
                      borderRadius: "6px",
                      background: "rgba(255,255,255,0.08)",
                      border: "1px solid rgba(255,255,255,0.14)",
                      color: "#e2e8f0",
                      fontSize: "0.74rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {allExpanded ? "Collapse all" : "Expand all"}
                  </button>
                )}
              </div>

              {!statusModeOpen && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    background: hasNoteFilter ? "rgba(251, 191, 36, 0.14)" : "rgba(255,255,255,0.04)",
                    border: hasNoteFilter ? "1px solid rgba(251, 191, 36, 0.45)" : "1px solid rgba(255,255,255,0.08)",
                    fontSize: "0.78rem",
                    color: hasNoteFilter ? "#fde68a" : "#cbd5e1",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={hasNoteFilter}
                    onChange={(e) => setHasNoteFilter(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-400 cursor-pointer"
                  />
                  <span>Has notes</span>
                </label>
              )}

              {/* Day switcher & day management */}
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <select
                  className="ag-tracker-select"
                  style={{ flex: 1, minWidth: 0, height: "38px", fontSize: "0.82rem", padding: "0 8px" }}
                  value={activeIndex}
                  onChange={(e) => {
                    const idx = Number(e.target.value)
                    setData((prev) => ({ ...prev, activeTrackerIndex: idx }))
                  }}
                  aria-label="Select tracker day"
                >
                  {data.trackers.map((tr, i) => (
                    <option key={tr.id} value={i}>
                      {tr.date || tr.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={(e) => {
                    setMoreMenuOpen(false)
                    if (statusModeOpen) exitStatusMode(false)
                    handleOpenDayDetails(e.currentTarget)
                  }}
                  title="Day details"
                  aria-label="Day details"
                  style={{ height: "38px", padding: "0 10px", borderRadius: "8px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.14)", color: "#e2e8f0", cursor: "pointer" }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleAddTracker()
                    setMoreMenuOpen(false)
                  }}
                  title="New day"
                  aria-label="Add new day"
                  style={{ height: "38px", padding: "0 10px", borderRadius: "8px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.14)", color: "#e2e8f0", cursor: "pointer" }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    handleDeleteTracker(activeIndex, e)
                    setMoreMenuOpen(false)
                  }}
                  title="Delete day"
                  aria-label="Delete this day"
                  style={{ height: "38px", padding: "0 10px", borderRadius: "8px", background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.35)", color: "#fca5a5", cursor: "pointer" }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </section>

            {/* c. DATA */}
            <section style={{ display: "flex", flexDirection: "column", gap: "6px", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <span style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                  Data
                </span>
                <span style={{ fontSize: "0.72rem", color: cloudSyncState === "error" ? "#fca5a5" : "#6ee7b7" }}>
                  {envBadgeInfo.env} · {cloudSyncState === "syncing" ? "Syncing..." : lastSyncedLabel ? `Synced ${lastSyncedLabel}` : cloudSyncState}
                  {queuedCount > 0 ? ` (${queuedCount} queued)` : ""}
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                <button
                  type="button"
                  onClick={() => {
                    void performCloudPull({ force: true })
                    setMoreMenuOpen(false)
                  }}
                  style={{ minHeight: "42px", padding: "0 10px", borderRadius: "8px", background: "rgba(16,185,129,0.14)", border: "1px solid rgba(16,185,129,0.4)", color: "#a7f3d0", fontSize: "0.82rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                >
                  <RefreshCw className={`h-4 w-4 shrink-0 ${cloudSyncState === "syncing" ? "animate-spin" : ""}`} />
                  <span>Sync now</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    if (statusModeOpen) exitStatusMode(false)
                    setReportsOpen(true)
                  }}
                  style={{ minHeight: "42px", padding: "0 10px", borderRadius: "8px", background: "rgba(59,130,246,0.14)", border: "1px solid rgba(59,130,246,0.4)", color: "#bfdbfe", fontSize: "0.82rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                >
                  <BarChart3 className="h-4 w-4 shrink-0" />
                  <span>Reports ({readyCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    if (statusModeOpen) exitStatusMode(false)
                    setCurrentAppOpen(true)
                  }}
                  style={{ minHeight: "42px", padding: "0 10px", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.14)", color: "#e2e8f0", fontSize: "0.82rem", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                >
                  <AppWindow className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>App</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    if (statusModeOpen) exitStatusMode(false)
                    router.push("/?page=type-subscriptions&add=1&returnTo=type-ag-tracker&category=AI%20Agents%20%26%20Platforms", { scroll: false })
                  }}
                  style={{ minHeight: "42px", padding: "0 10px", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.14)", color: "#e2e8f0", fontSize: "0.82rem", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                >
                  <CreditCard className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Paid</span>
                </button>
              </div>

              {mergeCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    if (statusModeOpen) exitStatusMode(false)
                    setMergeModalOpen(true)
                  }}
                  style={{ minHeight: "42px", padding: "0 12px", borderRadius: "8px", background: "rgba(245,158,11,0.16)", border: "1px solid rgba(245,158,11,0.45)", color: "#fde68a", fontSize: "0.82rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Upload this browser&apos;s saved data ({mergeCandidates.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  const target = e.currentTarget
                  setMoreMenuOpen(false)
                  if (statusModeOpen) exitStatusMode(false)
                  handleOpenDataMenu(target)
                }}
                style={{ minHeight: "42px", padding: "0 12px", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.14)", color: "#e2e8f0", fontSize: "0.82rem", fontWeight: 600, display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
              >
                <Download className="h-4 w-4 text-indigo-400 shrink-0" />
                <span>Data &amp; Backup (Export / Import / Print / History)</span>
              </button>
            </section>

            {/* d. LOG */}
            <section style={{ display: "flex", flexDirection: "column", gap: "6px", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "10px" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                Log
              </div>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  if (statusModeOpen) exitStatusMode(false)
                  setQuickLogOpen(true)
                }}
                style={{ minHeight: "42px", padding: "0 12px", borderRadius: "8px", background: "rgba(245,158,11,0.14)", border: "1px solid rgba(245,158,11,0.4)", color: "#fde68a", fontSize: "0.84rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
              >
                <Zap className="h-4 w-4 text-amber-400 fill-amber-400 shrink-0" />
                <span>Quick Log</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  setManageAppNamesOpen(true)
                }}
                style={{ minHeight: "42px", padding: "0 12px", borderRadius: "8px", background: "rgba(56,189,248,0.1)", border: "1px solid rgba(56,189,248,0.3)", color: "#bae6fd", fontSize: "0.82rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
              >
                <AppWindow className="h-4 w-4 shrink-0" />
                <span>Manage app names</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  setToolbarCustomizeOpen(true)
                }}
                style={{ minHeight: "42px", padding: "0 12px", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.14)", color: "#e2e8f0", fontSize: "0.82rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
              >
                <Edit2 className="h-4 w-4 shrink-0" />
                <span>Customize toolbar</span>
              </button>
            </section>

            {/* e. HELP */}
            <section style={{ display: "flex", flexDirection: "column", gap: "6px", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "10px" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                Help
              </div>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  if (statusModeOpen) {
                    setStatusModeHelpOpen(true)
                  } else {
                    setHelpOpen(true)
                  }
                }}
                style={{ minHeight: "42px", padding: "0 12px", borderRadius: "8px", background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)", color: "#6ee7b7", fontSize: "0.84rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}
              >
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>Help &amp; Process Guide</span>
              </button>
            </section>
          </div>
        </div>,
        document.body
      )}

      {/* Unified Tracker Selector Popover (Normal View & Status Mode) */}
      {statusDateMenuOpen && typeof document !== "undefined" && (() => {
        const pad = (n: number) => String(n).padStart(2, "0")
        const nowLocal = new Date(nowTick)
        const todayYmd = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(nowLocal.getDate())}`
        const visibleOpts = sortedDayOptions.filter((o) => {
          const tr = data.trackers[o.origIdx]
          if (!tr) return false
          const tags = getTrackerTags(tr)
          if (trackerAppFilter !== "ALL" && !tags.some((t) => t.toLowerCase() === trackerAppFilter.toLowerCase())) {
            return false
          }
          const q = statusDateSearch.trim().toLowerCase()
          if (!q) return true
          return `${o.label} ${tags.join(" ")}`.toLowerCase().includes(q)
        })
        const curPos = visibleOpts.findIndex((o) => o.origIdx === activeIndex)
        const newerOpt = curPos > 0 ? visibleOpts[curPos - 1] : null
        const olderOpt = curPos >= 0 && curPos < visibleOpts.length - 1 ? visibleOpts[curPos + 1] : null
        const todayOpt = sortedDayOptions.find((o) => (o.day || "").split("T")[0] === todayYmd) || null

        const selectDayIdx = (idx: number) => {
          setData((prev) => ({ ...prev, activeTrackerIndex: idx }))
          setStatusDateMenuOpen(null)
        }

        return createPortal(
          <div
            style={{ position: "fixed", inset: 0, zIndex: 2147483155 }}
            onClick={() => setStatusDateMenuOpen(null)}
          >
            <div
              role="dialog"
              aria-label="Select tracker"
              className="journal-root rounded-xl bg-[#0f172a] border border-sky-400/40 shadow-2xl p-2 space-y-2 text-xs text-white"
              style={{
                position: "fixed",
                top: `${statusDateMenuOpen.top}px`,
                left: `${statusDateMenuOpen.left}px`,
                width: "268px",
                maxWidth: "calc(100vw - 16px)",
                zIndex: 2147483160,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  disabled={!olderOpt}
                  onClick={() => olderOpt && selectDayIdx(olderOpt.origIdx)}
                  className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 disabled:opacity-35 text-[11px] font-semibold cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!todayOpt || todayOpt.origIdx === activeIndex}
                  onClick={() => todayOpt && selectDayIdx(todayOpt.origIdx)}
                  className="px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/35 disabled:opacity-35 border border-sky-400/40 text-sky-200 text-[11px] font-bold cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  disabled={!newerOpt}
                  onClick={() => newerOpt && selectDayIdx(newerOpt.origIdx)}
                  className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 disabled:opacity-35 text-[11px] font-semibold cursor-pointer"
                >
                  Next
                </button>
              </div>
              {sortedDayOptions.length > 10 && (
                <input
                  type="text"
                  value={statusDateSearch}
                  onChange={(e) => setStatusDateSearch(e.target.value)}
                  placeholder="Search trackers..."
                  className="w-full h-7 px-2 rounded-md bg-black/50 border border-white/15 text-xs text-white"
                />
              )}
              <div className="max-h-48 overflow-y-auto space-y-0.5 border-t border-white/10 pt-1">
                {visibleOpts.map((opt) => {
                  const isActive = opt.origIdx === activeIndex
                  const tr = data.trackers[opt.origIdx]
                  const tags = tr ? getTrackerTags(tr) : []
                  const isOptToday = (opt.day || "").split("T")[0] === todayYmd
                  return (
                    <button
                      key={`st-day-${opt.id}`}
                      type="button"
                      onClick={() => selectDayIdx(opt.origIdx)}
                      className={`w-full text-left px-2 py-1.5 rounded-md cursor-pointer flex flex-wrap items-center gap-1 ${
                        isActive
                          ? "bg-sky-500/25 text-sky-200 font-bold"
                          : "hover:bg-white/10 text-slate-200"
                      }`}
                    >
                      <span className="truncate">{opt.day ? formatDisplayDateOnly(opt.day) : "No Date"}</span>
                      {tags.map((t) => (
                        <span key={`${opt.id}-${t}`} className="px-1 py-0 rounded bg-violet-500/20 text-violet-200 text-[9px] font-semibold">
                          {t}
                        </span>
                      ))}
                      {isOptToday && (
                        <span className="ml-auto px-1 py-0 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                          Today
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="border-t border-white/10 pt-1.5 flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleCreateTrackerForDate(todayYmd)}
                  className="w-full text-left px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-semibold cursor-pointer"
                >
                  + New tracker (today)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusDateMenuOpen(null)
                    setTrackerDialog({ mode: "new", day: todayYmd, appName: "", appTags: [] })
                  }}
                  className="w-full text-left px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  + New tracker (pick date)
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateLastTracker}
                  className="w-full text-left px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  Duplicate last tracker
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      })()}

      {/* New / Edit Tracker Dialog */}
      {trackerDialog && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[2147483180] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setTrackerDialog(null)}
          role="dialog"
          aria-modal="true"
          aria-label={trackerDialog.mode === "new" ? "New tracker" : "Edit tracker"}
        >
          <div
            className="journal-root w-full max-w-md rounded-2xl bg-[#0f172a] border border-sky-400/40 p-4 space-y-3 text-xs text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">
                {trackerDialog.mode === "new" ? "New Tracker" : "Edit Tracker"}
              </h3>
              <button type="button" onClick={() => setTrackerDialog(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Date</span>
              <input
                type="date"
                value={trackerDialog.day}
                onChange={(e) => setTrackerDialog({ ...trackerDialog, day: e.target.value })}
                className="w-full h-9 px-2.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white"
              />
            </label>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400">Apps</span>
                <button
                  type="button"
                  onClick={() => setManageAppNamesOpen(true)}
                  className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                >
                  Manage app names
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-lg bg-black/30 border border-white/10">
                {allTrackerAppNames.map((n) => {
                  const active = trackerDialog.appTags.some((t) => t.toLowerCase() === n.toLowerCase())
                  return (
                    <button
                      key={`dlg-app-${n}`}
                      type="button"
                      onClick={() =>
                        setTrackerDialog({
                          ...trackerDialog,
                          appTags: active
                            ? trackerDialog.appTags.filter((t) => t.toLowerCase() !== n.toLowerCase())
                            : [...trackerDialog.appTags, n],
                        })
                      }
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold cursor-pointer ${
                        active
                          ? "bg-violet-600/35 border-violet-400 text-white"
                          : "bg-white/5 border-white/15 text-slate-300"
                      }`}
                    >
                      {n}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTrackerDialog(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (trackerDialog.mode === "new") {
                    handleCreateTrackerForDate(trackerDialog.day, trackerDialog.appTags[0] || "", trackerDialog.appTags)
                  } else {
                    updateData((prev) => {
                      const nextTrackers = prev.trackers.map((tr, i) =>
                        i === activeIndex
                          ? {
                              ...tr,
                              day: trackerDialog.day,
                              title: formatDisplayDateOnly(trackerDialog.day),
                              appName: trackerDialog.appTags[0] || "",
                              appTags: trackerDialog.appTags,
                            }
                          : tr
                      )
                      return { ...prev, trackers: nextTrackers }
                    })
                  }
                  setTrackerDialog(null)
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold text-white cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Manage App Names Dialog */}
      {manageAppNamesOpen && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[2147483190] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setManageAppNamesOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Manage app names"
        >
          <div
            className="journal-root w-full max-w-sm rounded-2xl bg-[#0f172a] border border-sky-400/40 p-4 space-y-3 text-xs text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Manage app names</h3>
              <button type="button" onClick={() => setManageAppNamesOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newCustomAppName}
                onChange={(e) => setNewCustomAppName(e.target.value)}
                placeholder="Custom app name..."
                className="flex-1 h-8 px-2.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => handleAddCustomAppName(newCustomAppName)}
                className="px-3 h-8 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold cursor-pointer"
              >
                Add
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {customAppNames.length === 0 ? (
                <p className="text-slate-400 text-center py-3">No custom names yet. SLH Apps are included automatically.</p>
              ) : (
                customAppNames.map((name, idx) => {
                  const usedCount = data.trackers.filter((tr) =>
                    getTrackerTags(tr).some((t) => t.toLowerCase() === name.toLowerCase())
                  ).length
                  return (
                    <div key={name} className="flex items-center gap-1.5 p-1.5 rounded-lg bg-white/5 border border-white/10">
                      {renameAppTarget?.oldName === name ? (
                        <input
                          type="text"
                          value={renameAppTarget.draft}
                          onChange={(e) => setRenameAppTarget({ ...renameAppTarget, draft: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameCustomAppName(name, renameAppTarget.draft)
                          }}
                          className="flex-1 h-7 px-2 rounded bg-black/50 border border-sky-400/50 text-xs text-white"
                        />
                      ) : (
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold truncate">{name}</div>
                          <div className="text-[10px] text-slate-400">{usedCount} tracker{usedCount === 1 ? "" : "s"}</div>
                        </div>
                      )}
                      <button type="button" onClick={() => handleMoveCustomAppName(idx, -1)} className="px-1 text-slate-400 hover:text-white cursor-pointer" aria-label="Move up">↑</button>
                      <button type="button" onClick={() => handleMoveCustomAppName(idx, 1)} className="px-1 text-slate-400 hover:text-white cursor-pointer" aria-label="Move down">↓</button>
                      {renameAppTarget?.oldName === name ? (
                        <button type="button" onClick={() => handleRenameCustomAppName(name, renameAppTarget.draft)} className="px-2 py-0.5 rounded bg-sky-600 text-[10px] font-bold cursor-pointer">Save</button>
                      ) : (
                        <button type="button" onClick={() => setRenameAppTarget({ oldName: name, draft: name })} className="p-1 text-sky-300 hover:bg-white/10 rounded cursor-pointer" aria-label={`Rename ${name}`}>
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                      <button type="button" onClick={() => handleDeleteCustomAppName(name)} className="p-1 text-rose-300 hover:bg-rose-500/20 rounded cursor-pointer" aria-label={`Delete ${name}`}>
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Customize Toolbar Dialog */}
      {toolbarCustomizeOpen && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[2147483190] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setToolbarCustomizeOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Customize toolbar"
        >
          <div
            className="journal-root w-full max-w-xs rounded-2xl bg-[#0f172a] border border-sky-400/40 p-4 space-y-2.5 text-xs text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Customize Toolbar</h3>
              <button type="button" onClick={() => setToolbarCustomizeOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            {(
              [
                ["selector", "Tracker selector"],
                ["status", "Status button"],
                ["newBtn", "New tracker"],
                ["editBtn", "Edit / rename"],
                ["deleteBtn", "Delete"],
                ["syncBtn", "Sync indicator"],
                ["filter", "App filter"],
                ["sort", "Sort"],
                ["usedToday", "Used today count"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={toolbarConfig[key]}
                  onChange={(e) => updateToolbarConfig({ [key]: e.target.checked })}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>,
        document.body
      )}

      {/* Help modal above Status Mode overlay */}
      {statusModeHelpOpen && typeof document !== "undefined" && createPortal(
        <div className="ag-status-mode-help-layer" style={{ position: "fixed", inset: 0, zIndex: 2147483060 }}>
          <AgAccountTrackerHelpModal
            isOpen
            onClose={() => setStatusModeHelpOpen(false)}
            theme={theme}
          />
        </div>,
        document.body
      )}

      {/* Account Note Popover / Bottom Sheet */}
      {accountNoteEditor && (() => {
        const liveRow = currentTracker.rows[accountNoteEditor.rIdx]
        const rowAgents = liveRow ? getRowAgents(liveRow) : []
        const agentDetails = liveRow
          ? rowAgents.map((ag) => {
              const agLines = liveRow.lines.filter((l) => l.agent === ag)
              const latestLine = [...agLines].sort((a, b) => (b.usedOn || "").localeCompare(a.usedOn || ""))[0]
              return {
                name: ag,
                status: latestLine?.status || "",
                statusReason:
                  latestLine?.statusReason !== undefined
                    ? latestLine.statusReason
                    : liveRow.statusReason || "",
                statusNote:
                  latestLine?.statusNote !== undefined
                    ? latestLine.statusNote
                    : liveRow.statusNote || "",
                statusNoteUpdatedAt:
                  latestLine?.statusNoteUpdatedAt || liveRow.statusNoteUpdatedAt,
              }
            })
          : []

        return (
          <AccountNotePopover
            accountLabel={liveRow?.label || accountNoteEditor.accountLabel}
            initialNote={liveRow?.note ?? accountNoteEditor.initialNote}
            noteUpdatedAt={liveRow?.noteUpdatedAt ?? accountNoteEditor.noteUpdatedAt}
            anchorRect={accountNoteEditor.anchorRect}
            isPhoneBottomSheet={!statusModeOpen && isPhoneViewport}
            showWhyStatus={statusModeOpen}
            rowChangedWithoutNote={Boolean(liveRow?.statusChangedWithoutNote)}
            agents={agentDetails}
            getStatusBadge={getStatusBadgeInfo}
            onChangeWhyStatus={(agName, next) =>
              handleUpdateRowStatusNote(accountNoteEditor.rIdx, next, agName)
            }
            onSave={(nextNote) => handleSaveAccountNote(accountNoteEditor.rIdx, nextNote)}
            onClose={() => setAccountNoteEditor(null)}
          />
        )
      })()}

      {/* Floating Status Popup Menu */}
      {statusMenu && (
        <StatusPopupMenu
          pos={statusMenu.pos}
          currentStatus={statusMenu.currentStatus}
          onSelect={(status) => {
            handleStatusChangeWithRules(statusMenu.rIdx, statusMenu.agentName, status)
          }}
          onClose={() => setStatusMenu(null)}
        />
      )}

      {/* Date Edit Popover */}
      {dateEditPopover && (
        <DateEditPopover
          field={dateEditPopover.field}
          initialVal={dateEditPopover.initialVal}
          pos={dateEditPopover.pos}
          onSave={(val) => handleSaveDateEdit(dateEditPopover.rIdx, dateEditPopover.agentName, dateEditPopover.field, val)}
          onClose={() => setDateEditPopover(null)}
        />
      )}

      {/* ══════════════════════════════════════════════════
          QUICK LOG POPUP
      ══════════════════════════════════════════════════ */}
      {quickLogOpen && (
        <div className="ag-tracker-modal-dialog-overlay" onClick={() => setQuickLogOpen(false)}>
          <div className={`ag-quick-log-card journal-theme-${theme}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="ag-tracker-modal-dialog-header">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-400 fill-amber-400" />
                Quick Log Account Status
              </h3>
              <button type="button" className="ag-tracker-btn ag-tracker-btn-icon" onClick={() => setQuickLogOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 flex flex-col gap-4">
              <div>
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1.5">Select Account:</label>
                <select className="ag-tracker-select font-semibold text-base py-2" value={quickLogAccount} onChange={(e) => setQuickLogAccount(e.target.value)}>
                  {googleAccountOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-2.5">
                <button type="button" className="ag-quick-log-btn-big ag-quick-log-btn-green" onClick={() => handleQuickLogStarted(quickLogAccount)}>
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /><span>Started using</span>
                </button>
                <div className="flex flex-col gap-1.5 p-2.5 rounded-lg border border-red-500/25 bg-red-500/5">
                  <div className="flex items-center gap-2">
                    <button type="button" className="ag-quick-log-btn-big ag-quick-log-btn-red flex-1" onClick={() => handleQuickLogOutOfTokens(quickLogAccount)}>
                      <span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span>Out of tokens</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-gray-400 whitespace-nowrap">Reset in:</span>
                    <select className="ag-tracker-select text-xs py-1" value={quickLogResetChoice} onChange={(e) => setQuickLogResetChoice(e.target.value)}>
                      <option value="default">{data.options?.accountResetHours?.[quickLogAccount] ?? 24}h (Account Default)</option>
                      <option value="5">5 hours</option>
                      <option value="12">12 hours</option>
                      <option value="24">24 hours</option>
                      <option value="72">3 days (72h)</option>
                      <option value="168">7 days (168h)</option>
                      <option value="custom">Custom hours...</option>
                    </select>
                    {quickLogResetChoice === "custom" && (
                      <input type="number" className="ag-tracker-input text-xs w-16 py-1" min="1" value={quickLogCustomHours} onChange={(e) => setQuickLogCustomHours(Number(e.target.value))} />
                    )}
                  </div>
                </div>
                <button type="button" className="ag-quick-log-btn-big ag-quick-log-btn-amber" onClick={() => handleQuickLogRunningLow(quickLogAccount)}>
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span>Running low</span>
                </button>
                <button
                  type="button"
                  className="ag-quick-log-btn-big"
                  style={{
                    background: "rgba(99,102,241,0.15)",
                    border: "1px solid rgba(99,102,241,0.3)",
                    color: "#a5b4fc",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    padding: "0.6rem 1rem",
                    borderRadius: "0.375rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  onClick={() => handleQuickLogDone(quickLogAccount)}
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" style={{ display: "inline-block" }} />
                  <span>Done</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          HISTORY MODAL
      ══════════════════════════════════════════════════ */}
      {historyOpen && (
        <div className="ag-tracker-modal-dialog-overlay" onClick={() => setHistoryOpen(false)}>
          <div className={`ag-tracker-modal-dialog journal-theme-${theme}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="ag-tracker-modal-dialog-header">
              <h3 className="text-base font-bold flex items-center gap-2">
                <History className="h-4 w-4 text-purple-400" />Past Cycle Archives
              </h3>
              <button type="button" className="ag-tracker-btn ag-tracker-btn-icon" onClick={() => setHistoryOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="ag-tracker-modal-dialog-body">
              {historyList.length === 0 ? (
                <div className="text-sm text-gray-500 p-4 text-center">No archived cycles saved yet. Use &quot;New Cycle&quot; to archive and start fresh.</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {historyList.map((item, idx) => (
                    <div key={item.id || idx} className="ag-history-item">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-white">{item.archiveFilename || `Cycle ${idx + 1}`}</span>
                        <span className="text-xs text-gray-400">{new Date(item.date).toLocaleString()}</span>
                      </div>
                      <button type="button" className="ag-tracker-btn ag-tracker-btn-primary" onClick={() => handleRestoreSnapshot(item.data)}>Restore</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", padding: "0.75rem 1.25rem", borderTop: "1px solid var(--border, rgba(255, 255, 255, 0.1))" }}>
              <button type="button" className="ag-tracker-btn" onClick={() => setHistoryOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          FULL-SCREEN NOTES EDITOR (Tracker Notes)
      ══════════════════════════════════════════════════ */}
      {fullScreenNotes !== null && (
        <div className={`ag-tracker-fullscreen-editor journal-theme-${theme}`} role="dialog" aria-modal="true">
          <div className="ag-tracker-fullscreen-header">
            <h3 className="ag-tracker-fullscreen-title">{fullScreenNotes.title}</h3>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <button type="button" className="ag-tracker-btn ag-tracker-btn-primary" onClick={() => setFullScreenNotes(null)}>Done</button>
              <button type="button" className="ag-tracker-btn ag-tracker-btn-icon" onClick={() => setFullScreenNotes(null)} title="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <textarea
            className="ag-tracker-fullscreen-textarea"
            placeholder="Type your detailed notes here..."
            value={fullScreenNotes.value}
            onChange={(e) => {
              const val = e.target.value
              setFullScreenNotes((prev) => (prev ? { ...prev, value: val } : null))
              if (fullScreenNotes.customCallback) fullScreenNotes.customCallback(val)
            }}
            autoFocus
          />
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          MANAGE GOOGLE ACCOUNT OPTIONS MODAL
      ══════════════════════════════════════════════════ */}
      {manageOptionsOpen && (
        <div className="ag-tracker-modal-dialog-overlay" onClick={() => setManageOptionsOpen(false)}>
          <div className={`ag-tracker-modal-dialog journal-theme-${theme}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="ag-tracker-modal-dialog-header">
              <h3 className="text-base font-bold">Manage Google Account Options</h3>
              <button type="button" className="ag-tracker-btn ag-tracker-btn-icon" onClick={() => setManageOptionsOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="ag-tracker-modal-dialog-body">
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <input className="ag-tracker-input" placeholder="Add new Google account option..." value={newOptionInput} onChange={(e) => setNewOptionInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleAddCustomGoogleAccount() }} />
                <button type="button" className="ag-tracker-btn ag-tracker-btn-primary" onClick={handleAddCustomGoogleAccount}><Plus className="h-4 w-4" /> Add</button>
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-400 mb-2">Account Reset Times (Hours until tokens recover):</p>
                <div className="ag-tracker-options-list">
                  {googleAccountOptions.map((opt) => (
                    <div key={opt} className="ag-tracker-option-item">
                      <span className="text-sm font-semibold">{opt}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-400">Reset:</span>
                        <input type="number" className="ag-tracker-input text-xs w-16 py-1 text-center" min="1" value={data.options?.accountResetHours?.[opt] ?? 24} onChange={(e) => handleUpdateResetHours(opt, Number(e.target.value))} />
                        <span className="text-xs text-gray-400">hrs</span>
                        {!DEFAULT_ROW_LABELS.includes(opt) && (
                          <button type="button" className="ag-tracker-btn ag-tracker-btn-danger ag-tracker-btn-icon ml-1" onClick={() => handleDeleteCustomGoogleAccount(opt)} title="Delete custom option">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", padding: "0.75rem 1.25rem", borderTop: "1px solid var(--border, rgba(255, 255, 255, 0.1))" }}>
              <button type="button" className="ag-tracker-btn" onClick={() => setManageOptionsOpen(false)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          BULK AGENTS MANAGER MODAL
      ══════════════════════════════════════════════════ */}
      {agentsModalOpen && (
        <div className="ag-tracker-modal-dialog-overlay" onClick={() => setAgentsModalOpen(false)}>
          <div
            className={`ag-tracker-modal-dialog journal-theme-${theme}`}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Manage Agents for All Accounts"
            style={{ width: "min(94vw, 460px)", maxHeight: "88vh", overflowY: "auto" }}
          >
            <div className="ag-tracker-modal-dialog-header">
              <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                <Bot className="h-4 w-4 text-violet-400" />
                <h3 className="text-base font-bold">Manage Agents</h3>
              </div>
              <button
                type="button"
                className="ag-tracker-btn ag-tracker-btn-icon"
                onClick={() => setAgentsModalOpen(false)}
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="ag-tracker-modal-dialog-body" style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              {/* Scope Choice */}
              <div
                style={{
                  padding: "0.65rem 0.75rem",
                  borderRadius: "8px",
                  background: "rgba(139, 92, 246, 0.08)",
                  border: "1px solid rgba(139, 92, 246, 0.28)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.4rem",
                }}
              >
                <div className="text-xs font-bold text-violet-200">Apply changes to:</div>
                <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer" title="Updates this day and remembers this setup as your saved default for future days">
                  <input
                    type="radio"
                    name="ag-agents-scope"
                    checked={agentsScope === "going_forward"}
                    onChange={() => setAgentsScope("going_forward")}
                    className="accent-violet-500"
                  />
                  <span><strong>This day and new days going forward</strong> (default)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer" title="Changes only the active day block without changing your saved default for future days">
                  <input
                    type="radio"
                    name="ag-agents-scope"
                    checked={agentsScope === "this_day"}
                    onChange={() => setAgentsScope("this_day")}
                    className="accent-violet-500"
                  />
                  <span>This day only</span>
                </label>
              </div>

              {/* Add Agent to ALL Accounts */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <div className="text-xs font-bold text-slate-200">Add to ALL accounts</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                  <select
                    className="ag-tracker-select"
                    style={{ fontSize: "0.75rem", padding: "0.35rem 0.5rem", flex: "1 1 130px", minWidth: 0 }}
                    value={bulkAddAgentChoice}
                    onChange={(e) => setBulkAddAgentChoice(e.target.value)}
                    title="Choose agent to add to every account"
                  >
                    {Array.from(new Set([...DEFAULT_AGENTS, ...customAgents])).map((ag) => (
                      <option key={ag} value={ag}>{ag}</option>
                    ))}
                    <option value="__other__">Other...</option>
                  </select>
                  {bulkAddAgentChoice === "__other__" && (
                    <input
                      type="text"
                      className="ag-tracker-input"
                      style={{ fontSize: "0.75rem", padding: "0.35rem 0.5rem", flex: "1 1 140px", minWidth: 0 }}
                      placeholder="Type agent name..."
                      value={bulkAddAgentCustom}
                      onChange={(e) => setBulkAddAgentCustom(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          handleBulkAddAgent()
                        }
                      }}
                    />
                  )}
                  <button
                    type="button"
                    className="ag-tracker-btn ag-tracker-btn-primary"
                    onClick={handleBulkAddAgent}
                    title="Add this agent with blank status and dates to all accounts in this day"
                    style={{ fontSize: "0.75rem", padding: "0.35rem 0.65rem", whiteSpace: "nowrap" }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add to ALL
                  </button>
                </div>
              </div>

              {/* Agents Currently Used in This Day Block */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                <div className="text-xs font-bold text-slate-200">
                  Agents in this day ({currentDayAgentsSummary.length})
                </div>
                {currentDayAgentsSummary.length === 0 ? (
                  <div className="text-xs text-slate-400">No agents currently configured on accounts in this day.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                    {currentDayAgentsSummary.map((item) => (
                      <div
                        key={item.agent}
                        style={{
                          padding: "0.55rem 0.65rem",
                          borderRadius: "8px",
                          background: "rgba(255,255,255,0.04)",
                          border: "1px solid rgba(255,255,255,0.08)",
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "0.5rem",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="text-sm font-bold text-white">{item.agent}</div>
                          <div className="text-[11px] text-slate-400">
                            On {item.accountCount} account{item.accountCount === 1 ? "" : "s"} &bull; {item.dataLineCount} line{item.dataLineCount === 1 ? "" : "s"} with data
                          </div>
                        </div>
                        <button
                          type="button"
                          className="ag-tracker-btn ag-tracker-btn-danger"
                          onClick={() => handleBulkRemoveAgent(item.agent)}
                          title={`Remove ${item.agent} from every account in this day`}
                          style={{ fontSize: "0.75rem", padding: "0.3rem 0.6rem", whiteSpace: "nowrap" }}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove from ALL accounts
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", padding: "0.75rem 1.25rem", borderTop: "1px solid var(--border, rgba(255, 255, 255, 0.1))" }}>
              <button type="button" className="ag-tracker-btn" onClick={() => setAgentsModalOpen(false)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* REPORTS */}
      <AgAccountTrackerReports
        isOpen={reportsOpen}
        onClose={() => setReportsOpen(false)}
        trackers={data.trackers}
        onUpdateAccountData={handleUpdateAccountFromReport}
        theme={theme}
      />

      {/* HELP */}
      <AgAccountTrackerHelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} theme={theme} />

      {/* CURRENT APP */}
      <CurrentAppModal isOpen={currentAppOpen} onClose={() => setCurrentAppOpen(false)} theme={theme} />

      {/* DATA MENU POPOVER */}
      <DataMenuPopover
        isOpen={dataMenuOpen}
        onClose={() => setDataMenuOpen(false)}
        pos={dataMenuPos}
        onPrintPdf={handlePrintPdf}
        onExportJson={handleExportJson}
        onImportJson={() => fileInputRef.current?.click()}
        onStartNewCycle={handleStartNewCycle}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      {/* DAY DETAILS MODAL / SHEET */}
      <DayDetailsModal
        isOpen={dayDetailsOpen}
        onClose={() => setDayDetailsOpen(false)}
        currentTracker={currentTracker}
        totalTrackers={data.trackers.length}
        journalAppNames={journalAppNames}
        onUpdateAppName={(name) => updateCurrentTracker((tr) => ({ ...tr, appName: name }))}
        onDayChange={handleDayChange}
        onDeleteCurrentDay={(e) => handleDeleteTracker(activeIndex, e)}
        onOpenManageDays={() => setManageDaysOpen(true)}
        theme={theme}
      />

      {/* MANAGE DAYS MODAL */}
      <ManageDaysModal
        isOpen={manageDaysOpen}
        onClose={() => setManageDaysOpen(false)}
        trackers={data.trackers}
        activeTrackerId={currentTracker.id}
        onDeleteDays={handleDeleteDays}
        theme={theme}
      />

      {/* SHARED PAID ACCOUNTS & SERVICES MODAL */}
      <PaidServicesModal
        isOpen={paidServicesOpen}
        onClose={() => setPaidServicesOpen(false)}
        source="ag-tracker"
      />

      {/* ONE-TIME BROWSER-TO-CLOUD MERGE MODAL */}
      <AgTrackerMergeModal
        isOpen={mergeModalOpen}
        candidates={mergeCandidates}
        onDownloadBackup={handleExportJson}
        onMerge={handleMergeBrowserData}
        onClose={() => setMergeModalOpen(false)}
      />

      {/* OPTIMISTIC CONCURRENCY CONFLICT MODAL */}
      <AgTrackerConflictModal
        conflicts={conflicts}
        onResolve={handleResolveConflict}
        onClose={() => setConflicts([])}
      />
    </>
  )
}

export default function AgAccountTrackerModal(props: AgAccountTrackerModalProps) {
  if (!props.isOpen) return null
  return (
    <TrackerErrorBoundary>
      <AgAccountTrackerModalInner {...props} />
    </TrackerErrorBoundary>
  )
}
