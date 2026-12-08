"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Camera,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Search,
  Share2,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { SmartSelect } from "@/components/health-ui/smart-select"
import { useAuth } from "@/components/auth-provider"
import {
  SS_DOC_STATUS_DEFAULTS,
  SS_DOC_TYPE_DEFAULTS,
  SS_ISSUER_DEFAULTS,
  SS_RELATED_TO_DEFAULTS,
  combineScannedPagesToPdf,
  createPaperworkSignedUrl,
  deletePaperworkFromStorage,
  deleteSSDocument,
  formatBytes,
  insertSSDocument,
  listSSDocuments,
  processPaperworkFile,
  updateSSDocument,
  uploadPaperworkToStorage,
  type SSDocumentRow,
} from "@/lib/ss-paperwork-service"
import { createSSCalendarReminder } from "@/lib/ss-calendar-reminder"
import { useDevicePref } from "@/lib/ss-ui-prefs"
import { daysUntilDate, formatUsDate } from "@/lib/social-security-types"
import { SSSensitiveDisplay, SSSensitiveInput } from "./SSSensitiveField"

type DocSortKey =
  | "newest"
  | "oldest"
  | "recently_added"
  | "az"
  | "type"
  | "status"
  | "action_due"
  | "related_to"

interface SSDocumentsPageProps {
  ssRecords: any[]
  allRecords: any[]
  addItem: (item: any) => Promise<any>
  onDocumentsLoaded?: (docs: SSDocumentRow[]) => void
}

const EMPTY_FORM = {
  title: "",
  doc_type: "SSA benefit award letter",
  related_to: "Retirement benefits",
  issuer: "SSA",
  doc_date: "",
  received_date: "",
  reference_number: "",
  status: "To do",
  action_due: "",
  tagsText: "",
  notes: "",
  linked_correspondence_ids: [] as string[],
  linked_medicare_item_ids: [] as string[],
  linked_task_ids: [] as string[],
  createCalendarReminder: true,
}

export function SSDocumentsPage({
  ssRecords,
  allRecords,
  addItem,
  onDocumentsLoaded,
}: SSDocumentsPageProps) {
  const { user } = useAuth()
  const [docs, setDocs] = useState<SSDocumentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  // Filters, search, sort & collapse (remembered per device via useEffect)
  const [search, setSearch] = useState("")
  const [showFilters, setShowFilters] = useState(false)
  const [filterType, setFilterType] = useDevicePref<string>("slh_ss_docs_filter_type_v1", "all")
  const [filterRelated, setFilterRelated] = useDevicePref<string>("slh_ss_docs_filter_related_v1", "all")
  const [filterStatus, setFilterStatus] = useDevicePref<string>("slh_ss_docs_filter_status_v1", "all")
  const [filterYear, setFilterYear] = useDevicePref<string>("slh_ss_docs_filter_year_v1", "all")
  const [needsActionOnly, setNeedsActionOnly] = useDevicePref<boolean>("slh_ss_docs_filter_needs_action_v1", false)
  const [sortBy, setSortBy] = useDevicePref<DocSortKey>("slh_ss_docs_sort_v1", "newest")
  const [expandedIds, setExpandedIds] = useDevicePref<Record<string, boolean>>("slh_ss_docs_expanded_v1", {})

  // Multi-select & bulk actions
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkStatus, setBulkStatus] = useState("Done")

  // Add / Edit Dialog state
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingDoc, setEditingDoc] = useState<SSDocumentRow | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [scanMode, setScanMode] = useState(false)
  const [scannedPages, setScannedPages] = useState<Array<{ id: string; file: File; previewUrl: string }>>([])
  const [dragActive, setDragActive] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progressText, setProgressText] = useState<string | null>(null)
  const [compressionMsg, setCompressionMsg] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const scanInputRef = useRef<HTMLInputElement | null>(null)

  // Lazy signed URLs for expanded image thumbnails + active viewer
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({})
  const [viewerDoc, setViewerDoc] = useState<SSDocumentRow | null>(null)
  const [viewerUrl, setViewerUrl] = useState<string | null>(null)
  const [viewerLoading, setViewerLoading] = useState(false)
  const [viewerError, setViewerError] = useState<string | null>(null)

  // Linkable items from already-loaded vault records (zero extra queries)
  const correspondenceItems = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "correspondence")
        .map((r) => ({
          id: String(r.id),
          label: `${r.item_metadata?.correspondence?.subject || r.title} (${formatUsDate(
            (r.item_metadata?.correspondence?.dateTime || "").slice(0, 10)
          )})`,
        })),
    [ssRecords]
  )
  const medicareChecklistItems = useMemo<Array<{ id: string; label: string }>>(() => {
    const med = ssRecords.find((r) => r?.item_metadata?.ssKind === "medicare_decision")?.item_metadata?.medicareDecision
    const list = Array.isArray(med?.partBRefusalChecklist) ? med.partBRefusalChecklist : []
    return list.map((it: any) => ({ id: String(it.id), label: String(it.title || "Medicare item") }))
  }, [ssRecords])
  const taskItems = useMemo(
    () =>
      ssRecords
        .filter((r) => r?.item_metadata?.ssKind === "task")
        .map((r) => ({
          id: String(r.id),
          label: String(r.item_metadata?.task?.title || r.title || "Task"),
        })),
    [ssRecords]
  )

  const refreshDocs = async () => {
    if (!user?.id) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    const res = await listSSDocuments(user.id)
    setDocs(res.data)
    setLoadError(res.error)
    setMissingTable(Boolean(res.missingTable))
    onDocumentsLoaded?.(res.data)
    setLoading(false)
  }

  useEffect(() => {
    refreshDocs()
  }, [user?.id])

  // Clean up object URLs for scanned pages when unmounted or cleared
  const clearScannedPages = () => {
    scannedPages.forEach((p) => URL.revokeObjectURL(p.previewUrl))
    setScannedPages([])
  }

  // Lazy load image thumbnail signed URL ONLY when a card is expanded
  const ensureThumbUrl = async (doc: SSDocumentRow) => {
    if (!doc.file_path || !doc.file_type?.startsWith("image/") || thumbUrls[doc.id]) return
    try {
      const url = await createPaperworkSignedUrl(doc.file_path)
      setThumbUrls((prev) => ({ ...prev, [doc.id]: url }))
    } catch {
      // Non-fatal thumbnail error
    }
  }

  const openViewer = async (doc: SSDocumentRow) => {
    setViewerDoc(doc)
    setViewerUrl(null)
    setViewerError(null)
    if (!doc.file_path) return
    setViewerLoading(true)
    try {
      const url = await createPaperworkSignedUrl(doc.file_path)
      setViewerUrl(url)
    } catch (err: any) {
      setViewerError(err?.message || "Could not load document preview.")
    } finally {
      setViewerLoading(false)
    }
  }

  const openAddDialog = () => {
    setEditingDoc(null)
    setForm(EMPTY_FORM)
    setSelectedFiles([])
    clearScannedPages()
    setScanMode(false)
    setProgressText(null)
    setCompressionMsg(null)
    setDialogOpen(true)
  }

  const openEditDialog = (doc: SSDocumentRow) => {
    setEditingDoc(doc)
    setForm({
      title: doc.title || "",
      doc_type: doc.doc_type || "Other",
      related_to: doc.related_to || "Other",
      issuer: doc.issuer || "SSA",
      doc_date: doc.doc_date || "",
      received_date: doc.received_date || "",
      reference_number: doc.reference_number || "",
      status: doc.status || "To do",
      action_due: doc.action_due || "",
      tagsText: (doc.tags || []).join(", "),
      notes: doc.notes || "",
      linked_correspondence_ids: doc.linked_correspondence_ids || [],
      linked_medicare_item_ids: doc.linked_medicare_item_ids || [],
      linked_task_ids: doc.linked_task_ids || [],
      createCalendarReminder: false,
    })
    setSelectedFiles([])
    clearScannedPages()
    setScanMode(false)
    setProgressText(null)
    setCompressionMsg(null)
    setDialogOpen(true)
  }

  const handleFilesPicked = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const arr = Array.from(fileList)
    setSelectedFiles((prev) => [...prev, ...arr])
    if (!form.title && arr[0]?.name) {
      const base = arr[0].name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim()
      setForm((f) => ({ ...f, title: base }))
    }
  }

  const handleScanPagesPicked = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const added = Array.from(fileList).map((file, i) => ({
      id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    setScannedPages((prev) => [...prev, ...added])
  }

  const moveScanPage = (idx: number, dir: -1 | 1) => {
    setScannedPages((prev) => {
      const target = idx + dir
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [moved] = copy.splice(idx, 1)
      copy.splice(target, 0, moved)
      return copy
    })
  }

  const removeScanPage = (id: string) => {
    setScannedPages((prev) => {
      const target = prev.find((p) => p.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((p) => p.id !== id)
    })
  }

  const toggleLinkId = (
    field: "linked_correspondence_ids" | "linked_medicare_item_ids" | "linked_task_ids",
    id: string
  ) => {
    setForm((prev) => {
      const cur = prev[field]
      return {
        ...prev,
        [field]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
      }
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) {
      toast.error("Please sign in to save documents.")
      return
    }
    const trimmedTitle = form.title.trim()
    if (!trimmedTitle) {
      toast.error("Please enter a document title.")
      return
    }

    setSaving(true)
    setProgressText("Preparing document...")
    setCompressionMsg(null)

    try {
      const tags = form.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      if (editingDoc) {
        // Optional file replacement
        let fileMeta: Partial<SSDocumentRow> = {}
        let oldFilePathToDelete: string | null = null
        let noteMsg: string | null = null

        if (scanMode && scannedPages.length > 0) {
          setProgressText(`Combining ${scannedPages.length} scanned page(s) into PDF...`)
          const combined = await combineScannedPagesToPdf(
            scannedPages.map((p) => p.file),
            trimmedTitle
          )
          noteMsg = combined.compressionNote
          setProgressText("Uploading combined PDF...")
          const uploaded = await uploadPaperworkToStorage(user.id, editingDoc.id, combined.file)
          fileMeta = { ...uploaded, page_count: combined.pageCount }
          if (editingDoc.file_path && editingDoc.file_path !== uploaded.file_path) {
            oldFilePathToDelete = editingDoc.file_path
          }
        } else if (selectedFiles.length > 0) {
          setProgressText("Optimizing file in browser...")
          const processed = await processPaperworkFile(selectedFiles[0])
          noteMsg = processed.compressionNote
          setProgressText("Uploading file to private storage...")
          const uploaded = await uploadPaperworkToStorage(user.id, editingDoc.id, processed.file)
          fileMeta = { ...uploaded, page_count: processed.pageCount }
          if (editingDoc.file_path && editingDoc.file_path !== uploaded.file_path) {
            oldFilePathToDelete = editingDoc.file_path
          }
        }

        setProgressText("Saving changes...")
        const updated = await updateSSDocument(user.id, editingDoc.id, {
          title: trimmedTitle,
          doc_type: form.doc_type || "Other",
          related_to: form.related_to || "Other",
          issuer: form.issuer || "SSA",
          doc_date: form.doc_date || null,
          received_date: form.received_date || null,
          reference_number: form.reference_number.trim() || null,
          status: form.status || "To do",
          action_due: form.action_due || null,
          tags,
          notes: form.notes.trim() || null,
          linked_correspondence_ids: form.linked_correspondence_ids,
          linked_medicare_item_ids: form.linked_medicare_item_ids,
          linked_task_ids: form.linked_task_ids,
          ...fileMeta,
        })

        if (oldFilePathToDelete) {
          await deletePaperworkFromStorage(oldFilePathToDelete)
        }
        if (form.action_due && form.createCalendarReminder) {
          await createSSCalendarReminder({
            sourceKey: `ss_doc:${updated.id}`,
            dateIso: form.action_due,
            genericTitle: "Social Security paperwork follow-up",
            records: allRecords,
            addItem,
          })
        }

        setDocs((prev) => {
          const next = prev.map((d) => (d.id === updated.id ? updated : d))
          onDocumentsLoaded?.(next)
          return next
        })
        toast.success(noteMsg ? `Document updated — ${noteMsg}` : "Document updated")
        clearScannedPages()
        setDialogOpen(false)
        setEditingDoc(null)
        return
      }

      // CREATE mode (supports 1 combined scanned PDF, 0 files metadata-only, or multiple uploaded files)
      const createdRows: SSDocumentRow[] = []
      const notesSummary: string[] = []

      if (scanMode && scannedPages.length > 0) {
        const docId = crypto.randomUUID()
        setProgressText(`Combining ${scannedPages.length} scanned page(s) into ONE PDF...`)
        const combined = await combineScannedPagesToPdf(
          scannedPages.map((p) => p.file),
          trimmedTitle
        )
        if (combined.compressionNote) {
          notesSummary.push(combined.compressionNote)
          setCompressionMsg(combined.compressionNote)
        }
        setProgressText("Uploading PDF to private storage...")
        const uploaded = await uploadPaperworkToStorage(user.id, docId, combined.file)
        setProgressText("Saving document record...")
        const row = await insertSSDocument(user.id, docId, {
          title: trimmedTitle,
          doc_type: form.doc_type || "Other",
          related_to: form.related_to || "Other",
          issuer: form.issuer || "SSA",
          doc_date: form.doc_date || null,
          received_date: form.received_date || null,
          reference_number: form.reference_number.trim() || null,
          status: form.status || "To do",
          action_due: form.action_due || null,
          tags,
          notes: form.notes.trim() || null,
          ...uploaded,
          page_count: combined.pageCount,
          linked_correspondence_ids: form.linked_correspondence_ids,
          linked_medicare_item_ids: form.linked_medicare_item_ids,
          linked_task_ids: form.linked_task_ids,
        })
        createdRows.push(row)
      } else if (selectedFiles.length > 0) {
        for (let i = 0; i < selectedFiles.length; i++) {
          const rawFile = selectedFiles[i]
          const docId = crypto.randomUUID()
          setProgressText(`Processing file ${i + 1} of ${selectedFiles.length}...`)
          const processed = await processPaperworkFile(rawFile)
          if (processed.compressionNote) {
            notesSummary.push(processed.compressionNote)
            setCompressionMsg(processed.compressionNote)
          }
          setProgressText(`Uploading file ${i + 1} of ${selectedFiles.length}...`)
          const uploaded = await uploadPaperworkToStorage(user.id, docId, processed.file)
          setProgressText(`Saving record ${i + 1} of ${selectedFiles.length}...`)
          const rowTitle =
            selectedFiles.length === 1 ? trimmedTitle : `${trimmedTitle} (${i + 1}/${selectedFiles.length})`
          const row = await insertSSDocument(user.id, docId, {
            title: rowTitle,
            doc_type: form.doc_type || "Other",
            related_to: form.related_to || "Other",
            issuer: form.issuer || "SSA",
            doc_date: form.doc_date || null,
            received_date: form.received_date || null,
            reference_number: form.reference_number.trim() || null,
            status: form.status || "To do",
            action_due: form.action_due || null,
            tags,
            notes: form.notes.trim() || null,
            ...uploaded,
            page_count: processed.pageCount,
            linked_correspondence_ids: form.linked_correspondence_ids,
            linked_medicare_item_ids: form.linked_medicare_item_ids,
            linked_task_ids: form.linked_task_ids,
          })
          createdRows.push(row)
        }
      } else {
        // Metadata-only document entry
        const docId = crypto.randomUUID()
        setProgressText("Saving document record...")
        const row = await insertSSDocument(user.id, docId, {
          title: trimmedTitle,
          doc_type: form.doc_type || "Other",
          related_to: form.related_to || "Other",
          issuer: form.issuer || "SSA",
          doc_date: form.doc_date || null,
          received_date: form.received_date || null,
          reference_number: form.reference_number.trim() || null,
          status: form.status || "To do",
          action_due: form.action_due || null,
          tags,
          notes: form.notes.trim() || null,
          file_path: null,
          file_name: null,
          file_type: null,
          file_size: null,
          page_count: 1,
          linked_correspondence_ids: form.linked_correspondence_ids,
          linked_medicare_item_ids: form.linked_medicare_item_ids,
          linked_task_ids: form.linked_task_ids,
        })
        createdRows.push(row)
      }

      if (form.action_due && form.createCalendarReminder && createdRows[0]) {
        await createSSCalendarReminder({
          sourceKey: `ss_doc:${createdRows[0].id}`,
          dateIso: form.action_due,
          genericTitle: "Social Security paperwork follow-up",
          records: allRecords,
          addItem,
        })
      }

      setDocs((prev) => {
        const next = [...createdRows, ...prev]
        onDocumentsLoaded?.(next)
        return next
      })
      toast.success(
        notesSummary.length > 0
          ? `Uploaded ${createdRows.length} document(s) — ${notesSummary[0]}`
          : `Saved ${createdRows.length} document(s)`
      )
      clearScannedPages()
      setSelectedFiles([])
      setDialogOpen(false)
    } catch (err: any) {
      // Never close dialog or lose form on failure!
      toast.error(err?.message || "Upload failed. Your form has been kept open so nothing is lost.")
    } finally {
      setSaving(false)
      setProgressText(null)
    }
  }

  const handleDeleteOne = async (doc: SSDocumentRow) => {
    if (!user?.id) return
    if (!window.confirm(`Delete "${doc.title}" and its stored file permanently?`)) return
    try {
      await deleteSSDocument(user.id, doc)
      setDocs((prev) => {
        const next = prev.filter((d) => d.id !== doc.id)
        onDocumentsLoaded?.(next)
        return next
      })
      setSelectedIds((prev) => prev.filter((id) => id !== doc.id))
      if (viewerDoc?.id === doc.id) setViewerDoc(null)
      toast.success("Document deleted")
    } catch (err: any) {
      toast.error(err?.message || "Could not delete document.")
    }
  }

  const handleBulkDelete = async () => {
    if (!user?.id || selectedIds.length === 0) return
    if (!window.confirm(`Delete ${selectedIds.length} selected document(s) and their files?`)) return
    const toDelete = docs.filter((d) => selectedIds.includes(d.id))
    let deleted = 0
    for (const d of toDelete) {
      try {
        await deleteSSDocument(user.id, d)
        deleted++
      } catch {}
    }
    setDocs((prev) => {
      const next = prev.filter((d) => !selectedIds.includes(d.id))
      onDocumentsLoaded?.(next)
      return next
    })
    setSelectedIds([])
    toast.success(`Deleted ${deleted} document(s)`)
  }

  const handleBulkStatus = async () => {
    if (!user?.id || selectedIds.length === 0) return
    try {
      const updatedList: SSDocumentRow[] = []
      for (const id of selectedIds) {
        const u = await updateSSDocument(user.id, id, { status: bulkStatus })
        updatedList.push(u)
      }
      const map = new Map(updatedList.map((u) => [u.id, u]))
      setDocs((prev) => {
        const next = prev.map((d) => map.get(d.id) || d)
        onDocumentsLoaded?.(next)
        return next
      })
      setSelectedIds([])
      toast.success(`Updated status to "${bulkStatus}" for ${updatedList.length} document(s)`)
    } catch (err: any) {
      toast.error(err?.message || "Bulk status update failed.")
    }
  }

  const handleBulkExport = () => {
    const chosen = docs.filter((d) => selectedIds.includes(d.id))
    if (chosen.length === 0) return
    const includeRefs = window.confirm(
      "Include reference numbers in this export? Click Cancel to export WITHOUT sensitive reference numbers."
    )
    const safeRows = chosen.map((d) => ({
      title: d.title,
      doc_type: d.doc_type,
      related_to: d.related_to,
      issuer: d.issuer,
      doc_date: d.doc_date,
      received_date: d.received_date,
      status: d.status,
      action_due: d.action_due,
      tags: d.tags,
      notes: d.notes,
      ...(includeRefs ? { reference_number: d.reference_number } : {}),
    }))
    const blob = new Blob([JSON.stringify(safeRows, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `ss-paperwork-metadata-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${chosen.length} document metadata record(s)`)
  }

  // Previous values for SmartSelect
  const prevDocTypes = useMemo(() => docs.map((d) => d.doc_type || "").filter(Boolean), [docs])
  const prevRelated = useMemo(() => docs.map((d) => d.related_to || "").filter(Boolean), [docs])
  const prevIssuers = useMemo(() => docs.map((d) => d.issuer || "").filter(Boolean), [docs])
  const prevStatuses = useMemo(() => docs.map((d) => d.status || "").filter(Boolean), [docs])
  const availableYears = useMemo(() => {
    const s = new Set<string>()
    docs.forEach((d) => {
      const y = (d.doc_date || d.received_date || d.created_at || "").slice(0, 4)
      if (/^\d{4}$/.test(y)) s.add(y)
    })
    return Array.from(s).sort().reverse()
  }, [docs])

  // Filtered + sorted list
  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = docs.filter((d) => {
      if (filterType !== "all" && (d.doc_type || "") !== filterType) return false
      if (filterRelated !== "all" && (d.related_to || "") !== filterRelated) return false
      if (filterStatus !== "all" && (d.status || "") !== filterStatus) return false
      if (filterYear !== "all") {
        const y = (d.doc_date || d.received_date || d.created_at || "").slice(0, 4)
        if (y !== filterYear) return false
      }
      if (needsActionOnly) {
        const needs = d.status === "Needs action" || d.status === "To do" || Boolean(d.action_due && d.status !== "Done" && d.status !== "Archived")
        if (!needs) return false
      }
      if (q) {
        const hay = [
          d.title,
          d.notes,
          d.reference_number,
          d.doc_type,
          d.related_to,
          d.issuer,
          ...(d.tags || []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortBy === "newest") return (b.doc_date || b.created_at || "").localeCompare(a.doc_date || a.created_at || "")
      if (sortBy === "oldest") return (a.doc_date || a.created_at || "").localeCompare(b.doc_date || b.created_at || "")
      if (sortBy === "recently_added") return (b.created_at || "").localeCompare(a.created_at || "")
      if (sortBy === "az") return (a.title || "").localeCompare(b.title || "")
      if (sortBy === "type") return (a.doc_type || "").localeCompare(b.doc_type || "")
      if (sortBy === "status") return (a.status || "").localeCompare(b.status || "")
      if (sortBy === "related_to") return (a.related_to || "").localeCompare(b.related_to || "")
      if (sortBy === "action_due") {
        const ad = a.action_due || "9999-12-31"
        const bd = b.action_due || "9999-12-31"
        return ad.localeCompare(bd)
      }
      return 0
    })
  }, [docs, search, filterType, filterRelated, filterStatus, filterYear, needsActionOnly, sortBy])

  const allExpanded = filteredDocs.length > 0 && filteredDocs.every((d) => expandedIds[d.id])
  const toggleAll = () => {
    const nextVal = !allExpanded
    const map: Record<string, boolean> = {}
    filteredDocs.forEach((d) => {
      map[d.id] = nextVal
      if (nextVal) ensureThumbUrl(d)
    })
    setExpandedIds(map)
  }

  const handlePrintViewer = () => {
    if (!viewerUrl) return
    const w = window.open(viewerUrl, "_blank")
    if (w) {
      w.addEventListener("load", () => {
        try {
          w.print()
        } catch {}
      })
    }
  }

  const handleShareViewer = async () => {
    if (!viewerDoc || !viewerUrl) return
    try {
      if (navigator.share) {
        const res = await fetch(viewerUrl)
        const blob = await res.blob()
        const file = new File([blob], viewerDoc.file_name || "document", { type: viewerDoc.file_type || blob.type })
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: viewerDoc.title, files: [file] })
          return
        }
      }
      toast.info("Use Download to save and share this private document safely.")
    } catch {
      // User cancelled share
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Paperwork &amp; Documents</h1>
          <p className="text-xs text-slate-400">
            Private encrypted-at-rest storage (ss-paperwork). Temporary 5-min signed links load only when opened.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <CollapseAllToggle allExpanded={allExpanded} onToggle={toggleAll} />
          <HealthTooltip content="Show or hide document filters">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Filter className="h-3.5 w-3.5" /> Filters
            </button>
          </HealthTooltip>
          <HealthTooltip content="Upload PDF/images or scan multi-page documents into one PDF">
            <button
              type="button"
              onClick={openAddDialog}
              className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add document
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Missing table / load error banner */}
      {loadError && (
        <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-100 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold">Could not load Paperwork documents</div>
            <div className="text-rose-200/90">{loadError}</div>
            {missingTable && (
              <div className="text-[11px] text-amber-200">
                Run the SQL migration in Supabase to create the private <code>ss-paperwork</code> bucket and <code>ss_documents</code> table, then refresh.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search + Sort bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, notes, reference #, tags..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
        </div>
        <HealthTooltip content="Sort documents (remembered on this device)">
          <select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DocSortKey)}
            className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          >
            <option value="newest">Newest (doc date)</option>
            <option value="oldest">Oldest (doc date)</option>
            <option value="recently_added">Recently added</option>
            <option value="az">A–Z (Title)</option>
            <option value="type">Type</option>
            <option value="status">Status</option>
            <option value="action_due">Action due soonest</option>
            <option value="related_to">Related to</option>
          </select>
        </HealthTooltip>
        <label className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={needsActionOnly}
            onChange={(e) => setNeedsActionOnly(e.target.checked)}
            className="h-3.5 w-3.5 accent-amber-500"
          />
          Needs action
        </label>
      </div>

      {/* Expandable Filter Panel */}
      {showFilters && (
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="all">All types</option>
            {Array.from(new Set([...SS_DOC_TYPE_DEFAULTS, ...prevDocTypes])).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select value={filterRelated} onChange={(e) => setFilterRelated(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="all">All related areas</option>
            {Array.from(new Set([...SS_RELATED_TO_DEFAULTS, ...prevRelated])).map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="all">All statuses</option>
            {Array.from(new Set([...SS_DOC_STATUS_DEFAULTS, ...prevStatuses])).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="all">All years</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="p-2.5 rounded-2xl bg-blue-500/15 border border-blue-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-blue-200">{selectedIds.length} selected</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
            >
              {SS_DOC_STATUS_DEFAULTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button type="button" onClick={handleBulkStatus} className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">
              Change status
            </button>
            <button type="button" onClick={handleBulkExport} className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold inline-flex items-center gap-1 cursor-pointer">
              <Download className="h-3.5 w-3.5" /> Export
            </button>
            <button type="button" onClick={handleBulkDelete} className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
            <button type="button" onClick={() => setSelectedIds([])} className="h-8 px-2 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Document Cards List */}
      {loading ? (
        <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading documents...
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center space-y-2 text-xs text-slate-400">
          <div>No documents match your current filters.</div>
          <button
            type="button"
            onClick={openAddDialog}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add your first document
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredDocs.map((doc) => {
            const isOpen = Boolean(expandedIds[doc.id])
            const isSelected = selectedIds.includes(doc.id)
            const isPdf = doc.file_type === "application/pdf"
            const isImage = Boolean(doc.file_type?.startsWith("image/"))
            const dueDays = daysUntilDate(doc.action_due)

            return (
              <div
                key={doc.id}
                className={`rounded-2xl bg-slate-900 border transition-colors overflow-hidden text-xs ${
                  isSelected ? "border-blue-500" : "border-slate-800"
                }`}
              >
                <div className="p-3 flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label={`Select ${doc.title}`}
                    onClick={() =>
                      setSelectedIds((prev) =>
                        prev.includes(doc.id) ? prev.filter((x) => x !== doc.id) : [...prev, doc.id]
                      )
                    }
                    className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                  >
                    {isSelected ? <CheckSquare className="h-4 w-4 text-blue-400" /> : <Square className="h-4 w-4" />}
                  </button>

                  {/* Lazy Thumbnail / Icon */}
                  <button
                    type="button"
                    onClick={() => openViewer(doc)}
                    className="h-10 w-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer hover:border-blue-500/50"
                    title="Open document viewer"
                  >
                    {isPdf ? (
                      <FileText className="h-5 w-5 text-rose-400" />
                    ) : isImage && thumbUrls[doc.id] ? (
                      <img src={thumbUrls[doc.id]} alt="" className="h-full w-full object-cover" />
                    ) : isImage ? (
                      <ImageIcon className="h-5 w-5 text-blue-400" />
                    ) : (
                      <FileText className="h-5 w-5 text-slate-500" />
                    )}
                  </button>

                  {/* Main card summary (clickable to open viewer or expand) */}
                  <div
                    className="min-w-0 flex-1 cursor-pointer"
                    onClick={() => {
                      const next = !isOpen
                      setExpandedIds((prev) => ({ ...prev, [doc.id]: next }))
                      if (next) ensureThumbUrl(doc)
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-white truncate">{doc.title}</span>
                      {doc.doc_type && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-200 border border-blue-500/25">
                          {doc.doc_type}
                        </span>
                      )}
                      {doc.status && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            doc.status === "Done"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : doc.status === "Needs action"
                              ? "bg-rose-500/20 text-rose-200"
                              : doc.status === "Waiting"
                              ? "bg-amber-500/20 text-amber-200"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {doc.status}
                        </span>
                      )}
                      {doc.action_due && doc.status !== "Done" && doc.status !== "Archived" && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-1 ${
                            dueDays !== null && dueDays <= 0
                              ? "bg-rose-500/25 text-rose-200"
                              : "bg-amber-500/20 text-amber-200"
                          }`}
                        >
                          <Calendar className="h-2.5 w-2.5" />
                          Due {formatUsDate(doc.action_due)}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                      {doc.doc_date && <span>Date: {formatUsDate(doc.doc_date)}</span>}
                      {doc.issuer && <span>• {doc.issuer}</span>}
                      {doc.related_to && <span>• {doc.related_to}</span>}
                      {doc.file_size ? <span>• {formatBytes(doc.file_size)}</span> : null}
                      {doc.page_count && doc.page_count > 1 ? <span>• {doc.page_count} pages</span> : null}
                    </div>
                  </div>

                  {/* Per-card Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {doc.file_path && (
                      <HealthTooltip content="Open document viewer (5-min signed URL)">
                        <button
                          type="button"
                          onClick={() => openViewer(doc)}
                          className="p-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 cursor-pointer"
                          aria-label="View document"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </HealthTooltip>
                    )}
                    <HealthTooltip content="Edit document details or replace file">
                      <button
                        type="button"
                        onClick={() => openEditDialog(doc)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        aria-label="Edit document"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </HealthTooltip>
                    <HealthTooltip content="Delete document and stored file">
                      <button
                        type="button"
                        onClick={() => handleDeleteOne(doc)}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                        aria-label="Delete document"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </HealthTooltip>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !isOpen
                        setExpandedIds((prev) => ({ ...prev, [doc.id]: next }))
                        if (next) ensureThumbUrl(doc)
                      }}
                      className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      aria-label={isOpen ? "Collapse card" : "Expand card"}
                    >
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Details */}
                {isOpen && (
                  <div className="px-4 pb-3 pt-2 border-t border-slate-800 space-y-2 bg-slate-950/40">
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-300">
                      {doc.received_date && <span>Received: {formatUsDate(doc.received_date)}</span>}
                      {doc.reference_number && (
                        <span className="inline-flex items-center gap-1">
                          Ref #: <SSSensitiveDisplay value={doc.reference_number} kind="ref" label="Reference number" />
                        </span>
                      )}
                      {doc.tags.length > 0 && (
                        <span>Tags: {doc.tags.map((t) => `#${t}`).join(" ")}</span>
                      )}
                    </div>
                    {doc.notes && <p className="text-slate-300 whitespace-pre-wrap">{doc.notes}</p>}
                    {(doc.linked_correspondence_ids.length > 0 ||
                      doc.linked_medicare_item_ids.length > 0 ||
                      doc.linked_task_ids.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-cyan-300">
                        <Link2 className="h-3 w-3" />
                        {doc.linked_correspondence_ids.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30">
                            {doc.linked_correspondence_ids.length} Call/Comm link(s)
                          </span>
                        )}
                        {doc.linked_medicare_item_ids.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30">
                            {doc.linked_medicare_item_ids.length} Medicare item(s)
                          </span>
                        )}
                        {doc.linked_task_ids.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30">
                            {doc.linked_task_ids.length} Task(s)
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ADD / EDIT DOCUMENT DIALOG */}
      {dialogOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-4 sm:p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div>
                <h2 className="text-sm font-black text-white">
                  {editingDoc ? "Edit Document" : "Add Paperwork Document"}
                </h2>
                <p className="text-[11px] text-slate-400">
                  PDF (up to 10 MB), JPG, PNG, WebP, or HEIC. Images resize automatically in your browser.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  clearScannedPages()
                  setDialogOpen(false)
                }}
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode Switch: Upload Files vs Scan Pages (Multi-Page PDF) */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setScanMode(false)}
                className={`h-8 px-3 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  !scanMode ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"
                }`}
              >
                <Upload className="h-3.5 w-3.5" /> Upload files
              </button>
              <button
                type="button"
                onClick={() => setScanMode(true)}
                className={`h-8 px-3 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  scanMode ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"
                }`}
              >
                <Camera className="h-3.5 w-3.5" /> Scan pages (combine into 1 PDF)
              </button>
            </div>

            {!scanMode ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  handleFilesPicked(e.dataTransfer.files)
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`p-4 rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors ${
                  dragActive
                    ? "border-blue-400 bg-blue-500/15"
                    : "border-slate-700 bg-slate-950/60 hover:border-slate-500"
                }`}
              >
                <Upload className="h-5 w-5 text-blue-400 mx-auto mb-1" />
                <div className="font-bold text-slate-200">
                  Drag &amp; drop files here, or click to choose
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Multiple files supported • PDF (max 10 MB), JPG, PNG, WebP, HEIC
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple={!editingDoc}
                  accept=".pdf,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                  onChange={(e) => {
                    handleFilesPicked(e.target.files)
                    e.target.value = ""
                  }}
                  className="hidden"
                />
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-300 font-semibold">
                    Take photos of each page — reorder or delete, then save as ONE PDF.
                  </span>
                  <button
                    type="button"
                    onClick={() => scanInputRef.current?.click()}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" /> Add page photo
                  </button>
                  <input
                    ref={scanInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    onChange={(e) => {
                      handleScanPagesPicked(e.target.files)
                      e.target.value = ""
                    }}
                    className="hidden"
                  />
                </div>
                {scannedPages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {scannedPages.map((pg, idx) => (
                      <div key={pg.id} className="rounded-lg bg-slate-900 border border-slate-700 p-1.5 space-y-1">
                        <img src={pg.previewUrl} alt={`Page ${idx + 1}`} className="h-24 w-full object-cover rounded" />
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-bold text-slate-300">Page {idx + 1}</span>
                          <div className="flex items-center gap-0.5">
                            <button type="button" onClick={() => moveScanPage(idx, -1)} disabled={idx === 0} className="p-0.5 text-slate-300 disabled:opacity-30 cursor-pointer"><ArrowUp className="h-3 w-3" /></button>
                            <button type="button" onClick={() => moveScanPage(idx, 1)} disabled={idx === scannedPages.length - 1} className="p-0.5 text-slate-300 disabled:opacity-30 cursor-pointer"><ArrowDown className="h-3 w-3" /></button>
                            <button type="button" onClick={() => removeScanPage(pg.id)} className="p-0.5 text-rose-400 cursor-pointer"><X className="h-3 w-3" /></button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Selected files preview chips */}
            {!scanMode && selectedFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedFiles.map((f, idx) => (
                  <span key={`${f.name}-${idx}`} className="px-2 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-200 inline-flex items-center gap-1.5 text-[11px]">
                    <span className="truncate max-w-[180px]">{f.name}</span>
                    <span className="text-slate-400">({formatBytes(f.size)})</span>
                    <button
                      type="button"
                      onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-300 hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {compressionMsg && (
              <div className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-[11px] font-semibold">
                {compressionMsg}
              </div>
            )}

            {/* Metadata Fields (all dates optional; SmartSelect for all dropdowns) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label className="text-slate-400 font-bold block mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. 2027 SSA COLA Notice"
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Document Type</label>
                <SmartSelect
                  fieldKey="ss_doc_type"
                  value={form.doc_type}
                  onChange={(v) => setForm({ ...form, doc_type: v })}
                  defaults={SS_DOC_TYPE_DEFAULTS}
                  previousValues={prevDocTypes}
                  placeholder="Select document type..."
                  compact
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Related To</label>
                <SmartSelect
                  fieldKey="ss_doc_related_to"
                  value={form.related_to}
                  onChange={(v) => setForm({ ...form, related_to: v })}
                  defaults={SS_RELATED_TO_DEFAULTS}
                  previousValues={prevRelated}
                  placeholder="Select topic..."
                  compact
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Issuer</label>
                <SmartSelect
                  fieldKey="ss_doc_issuer"
                  value={form.issuer}
                  onChange={(v) => setForm({ ...form, issuer: v })}
                  defaults={SS_ISSUER_DEFAULTS}
                  previousValues={prevIssuers}
                  placeholder="Select issuer..."
                  compact
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Status</label>
                <SmartSelect
                  fieldKey="ss_doc_status"
                  value={form.status}
                  onChange={(v) => setForm({ ...form, status: v })}
                  defaults={SS_DOC_STATUS_DEFAULTS}
                  previousValues={prevStatuses}
                  placeholder="Select status..."
                  compact
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Document Date (optional)</label>
                <input
                  type="date"
                  value={form.doc_date}
                  onChange={(e) => setForm({ ...form, doc_date: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Received Date (optional)</label>
                <input
                  type="date"
                  value={form.received_date}
                  onChange={(e) => setForm({ ...form, received_date: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Action Due Date (optional)</label>
                <input
                  type="date"
                  value={form.action_due}
                  onChange={(e) => setForm({ ...form, action_due: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
                {form.action_due && (
                  <label className="flex items-center gap-1.5 text-[11px] text-cyan-300 mt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.createCalendarReminder}
                      onChange={(e) => setForm({ ...form, createCalendarReminder: e.target.checked })}
                      className="h-3.5 w-3.5 accent-cyan-500"
                    />
                    Add generic Calendar reminder (no private details in title)
                  </label>
                )}
              </div>

              <div>
                <label className="text-slate-400 font-bold block mb-1">Reference / Confirmation # (masked)</label>
                <SSSensitiveInput
                  value={form.reference_number}
                  onChange={(v) => setForm({ ...form, reference_number: v })}
                  placeholder="Masked by default (last 4 shown)"
                  label="Reference number"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-slate-400 font-bold block mb-1">Tags (comma-separated)</label>
                <input
                  type="text"
                  value={form.tagsText}
                  onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                  placeholder="e.g. 2027, Part B, certified mail"
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-slate-400 font-bold block mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Summary or next steps..."
                  className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>

            {/* Links to Correspondence, Medicare Checklist & Tasks */}
            {(correspondenceItems.length > 0 || medicareChecklistItems.length > 0 || taskItems.length > 0) && (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5" /> Link to Calls, Medicare Items &amp; Tasks
                </div>
                {correspondenceItems.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Contacts &amp; Call Log</div>
                    <div className="flex flex-wrap gap-1.5">
                      {correspondenceItems.slice(0, 8).map((c) => {
                        const active = form.linked_correspondence_ids.includes(c.id)
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleLinkId("linked_correspondence_ids", c.id)}
                            className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                              active ? "bg-cyan-500/20 border-cyan-400 text-cyan-100" : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            {c.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                {medicareChecklistItems.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Medicare Checklist</div>
                    <div className="flex flex-wrap gap-1.5">
                      {medicareChecklistItems.map((m) => {
                        const active = form.linked_medicare_item_ids.includes(m.id)
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleLinkId("linked_medicare_item_ids", m.id)}
                            className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                              active ? "bg-cyan-500/20 border-cyan-400 text-cyan-100" : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            {m.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                {taskItems.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Today Tasks</div>
                    <div className="flex flex-wrap gap-1.5">
                      {taskItems.slice(0, 8).map((t) => {
                        const active = form.linked_task_ids.includes(t.id)
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => toggleLinkId("linked_task_ids", t.id)}
                            className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                              active ? "bg-cyan-500/20 border-cyan-400 text-cyan-100" : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            {t.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Progress & Buttons */}
            {progressText && (
              <div className="flex items-center gap-2 text-blue-300 font-semibold">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{progressText}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  clearScannedPages()
                  setDialogOpen(false)
                }}
                className="min-h-[40px] px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {saving ? "Saving..." : editingDoc ? "Save changes" : "Save document"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* IN-APP VIEWER MODAL (5-min signed URL, Download, Print, Share, Edit) */}
      {viewerDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => setViewerDoc(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-black text-white truncate">{viewerDoc.title}</div>
                <div className="text-[11px] text-slate-400">
                  {viewerDoc.doc_type} • {viewerDoc.issuer} {viewerDoc.doc_date ? `• ${formatUsDate(viewerDoc.doc_date)}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {viewerUrl && (
                  <>
                    <a
                      href={viewerUrl}
                      download={viewerDoc.file_name || viewerDoc.title}
                      className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </a>
                    <button
                      type="button"
                      onClick={handlePrintViewer}
                      className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print
                    </button>
                    <button
                      type="button"
                      onClick={handleShareViewer}
                      className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = viewerDoc
                    setViewerDoc(null)
                    openEditDialog(target)
                  }}
                  className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setViewerDoc(null)}
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-slate-950 min-h-[360px]">
              {!viewerDoc.file_path ? (
                <div className="text-xs text-slate-400 text-center space-y-2">
                  <p>No file attached to this record yet.</p>
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewerDoc
                      setViewerDoc(null)
                      openEditDialog(target)
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold cursor-pointer"
                  >
                    Attach a file
                  </button>
                </div>
              ) : viewerLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin" /> Creating temporary 5-minute private link...
                </div>
              ) : viewerError ? (
                <div className="text-xs text-rose-300">{viewerError}</div>
              ) : viewerUrl ? (
                viewerDoc.file_type === "application/pdf" ? (
                  <iframe src={viewerUrl} title={viewerDoc.title} className="w-full h-[72vh] rounded-lg bg-white" />
                ) : (
                  <img src={viewerUrl} alt={viewerDoc.title} className="max-h-[75vh] object-contain rounded-lg" />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
