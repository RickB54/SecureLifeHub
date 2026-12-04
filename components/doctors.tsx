"use client"

import { useState, useMemo, useEffect } from "react"
import { isRecordArchived, countArchivedRecords, useShowArchived } from "@/lib/health-archive"
import { ArchiveActionButton, ShowArchivedToggle } from "./health-ui/health-archive-controls"
import {
  Users,
  Plus,
  Search,
  Trash2,
  Edit3,
  Phone,
  Mail,
  MapPin,
  Stethoscope,
  Building2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Clock,
  Printer,
  Hospital,
  Sparkles,
  Check,
  X,
  MessageSquare,
} from "lucide-react"
import { toast } from "sonner"
import {
  FieldSuggestionInput,
  extractHealthSuggestions,
  FACILITY_TYPES,
  type FacilityType,
} from "./health-ui/health-field-helpers"
import { SmartSelect } from "./health-ui/smart-select"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { CollapseAllToggle } from "./health-ui/collapse-all-toggle"
import {
  CorrespondenceLogModal,
  type CorrespondenceProviderRef,
} from "./health-ui/correspondence-log-modal"
import {
  extractCorrespondenceEntries,
  formatLocalMmDdYyyy,
  getOpenFollowUps,
  getProviderCorrespondenceStats,
} from "@/lib/correspondence-utils"
import {
  getCachedHealthRecords,
  loadSharedHealthRecords,
  subscribeHealthStore,
  upsertSharedHealthRecord,
  removeSharedHealthRecord,
} from "@/lib/health-store"

const normalizeUrl = (url?: string) => {
  if (!url) return ""
  const trimmed = url.trim()
  if (!trimmed) return ""
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

interface DoctorsProps {
  records: any[]
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  deleteItem: (id: string) => Promise<any>
  theme: string
  onOpenHelp?: (targetId?: string) => void
  setActivePage?: (page: string) => void
}

export default function Doctors({
  records,
  addItem,
  updateItem,
  deleteItem,
  theme,
  onOpenHelp,
  setActivePage,
}: DoctorsProps) {
  const [subTab, setSubTab] = useState<"doctors" | "facilities">("doctors")

  // Doctors state
  const [showAddModal, setShowAddModal] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [editingDoctor, setEditingDoctor] = useState<any>(null)

  // Facilities state
  const [showFacilityModal, setShowFacilityModal] = useState(false)
  const [editingFacility, setEditingFacility] = useState<any>(null)
  const [facilitySearch, setFacilitySearch] = useState("")
  const [facilityTypeFilter, setFacilityTypeFilter] = useState<string>("all")
  const [facilitySort, setFacilitySort] = useState<"name_asc" | "newest" | "type">("name_asc")
  const [expandedFacilities, setExpandedFacilities] = useState<Record<string, boolean>>({})
  const [importingFacilities, setImportingFacilities] = useState(false)
  const [docSections, setDocSections] = useState<{ summary: boolean; doctors: boolean; facilities: boolean }>({
    summary: true,
    doctors: true,
    facilities: false,
  })
  const [specialtyFilter, setSpecialtyFilter] = useState("all")

  // Hydrate remembered sections & expanded facilities state after mount
  useEffect(() => {
    try {
      const rawSec = localStorage.getItem("slh_doctors_sections_v1")
      if (rawSec) {
        const parsed = JSON.parse(rawSec)
        setDocSections({
          summary: parsed.summary !== false,
          doctors: parsed.doctors !== false,
          facilities: Boolean(parsed.facilities),
        })
      }
      const raw = localStorage.getItem("slh_facilities_expanded_v1")
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") setExpandedFacilities(parsed)
      }
    } catch {
      // ignore
    }
  }, [])

  const updateDocSections = (
    updater: (prev: { summary: boolean; doctors: boolean; facilities: boolean }) => {
      summary: boolean
      doctors: boolean
      facilities: boolean
    }
  ) => {
    setDocSections((prev) => {
      const next = updater(prev)
      try {
        localStorage.setItem("slh_doctors_sections_v1", JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const updateExpandedFacilities = (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => {
    setExpandedFacilities((prev) => {
      const next = updater(prev)
      try {
        localStorage.setItem("slh_facilities_expanded_v1", JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  // Correspondence Log modal state
  const [correspondenceModal, setCorrespondenceModal] = useState<{
    open: boolean
    mode: "provider" | "master"
    provider?: CorrespondenceProviderRef | null
    openForm?: boolean
    highlightId?: string | null
  }>({ open: false, mode: "master" })

  // Open Master Correspondence Log ONLY when explicitly navigated via ?correspondence=master,
  // then immediately strip the query param so Refresh, Back, or leaving Visit Hub never auto-reopens it.
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      // One-time cleanup of any stale persisted modal-open flag
      localStorage.removeItem("slh_correspondence_modal_open")
    } catch {}
    const url = new URL(window.location.href)
    if (url.searchParams.get("correspondence") === "master") {
      const corrId = url.searchParams.get("corrId")
      setCorrespondenceModal({
        open: true,
        mode: "master",
        provider: null,
        openForm: false,
        highlightId: corrId || null,
      })
      url.searchParams.delete("correspondence")
      url.searchParams.delete("corrId")
      window.history.replaceState({}, "", url.pathname + url.search)
    }
  }, [])

  // Reuse shared cached Health Hub store (zero duplicate fetches across tabs)
  const [sharedRecords, setSharedRecords] = useState<any[] | null>(() => getCachedHealthRecords())

  useEffect(() => {
    const unsub = subscribeHealthStore((data) => setSharedRecords(data))
    loadSharedHealthRecords()
    return unsub
  }, [])

  const effectiveRecords = sharedRecords && sharedRecords.length > 0 ? sharedRecords : records
  const healthSuggestions = useMemo(() => extractHealthSuggestions(effectiveRecords), [effectiveRecords])

  const correspondenceEntries = useMemo(
    () => extractCorrespondenceEntries(effectiveRecords).filter((c) => !isRecordArchived(c)),
    [effectiveRecords]
  )
  const openCorrespondenceFollowUps = useMemo(
    () => getOpenFollowUps(correspondenceEntries),
    [correspondenceEntries]
  )

  const { showArchived: showArchivedDoctors, setShowArchived: setShowArchivedDoctors } = useShowArchived("doctors")

  const allDoctors = useMemo(() => {
    return effectiveRecords
      .filter(
        (r) =>
          r.type === "doctor-record" ||
          r.category === "My Doctors" ||
          r.category === "Doctors" ||
          r.item_metadata?.is_doctor === true ||
          r.item_metadata?.custom_type === "doctor-record"
      )
      .sort((a, b) => (a.title || "").localeCompare(b.title || ""))
  }, [effectiveRecords])

  const doctors = useMemo(
    () => (showArchivedDoctors ? allDoctors : allDoctors.filter((d) => !isRecordArchived(d))),
    [allDoctors, showArchivedDoctors]
  )

  const facilities = useMemo(() => {
    return effectiveRecords
      .filter(
        (r) =>
          r.type === "facility-record" ||
          r.category === "Medical Facilities" ||
          r.item_metadata?.is_facility === true ||
          r.item_metadata?.custom_type === "facility-record"
      )
  }, [effectiveRecords])

  const distinctSpecialties = useMemo(() => {
    const set = new Set<string>()
    for (const d of doctors) {
      const s = String(d.item_metadata?.specialty || "").trim()
      if (s) set.add(s)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [doctors])

  const filteredDoctors = doctors.filter((dr) => {
    if (specialtyFilter !== "all" && String(dr.item_metadata?.specialty || "").trim() !== specialtyFilter) {
      return false
    }
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      dr.title?.toLowerCase().includes(q) ||
      dr.item_metadata?.specialty?.toLowerCase().includes(q) ||
      dr.item_metadata?.facility?.toLowerCase().includes(q)
    )
  })

  const filteredFacilities = useMemo(() => {
    const q = facilitySearch.toLowerCase().trim()
    const list = facilities.filter((fac) => {
      if (facilityTypeFilter !== "all" && (fac.item_metadata?.facilityType || "Clinic") !== facilityTypeFilter) {
        return false
      }
      if (!q) return true
      return (
        fac.title?.toLowerCase().includes(q) ||
        fac.item_metadata?.facilityType?.toLowerCase().includes(q) ||
        fac.item_metadata?.address?.toLowerCase().includes(q) ||
        fac.item_metadata?.phone?.toLowerCase().includes(q)
      )
    })

    return [...list].sort((a, b) => {
      if (facilitySort === "newest") {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      }
      if (facilitySort === "type") {
        return (a.item_metadata?.facilityType || "Other").localeCompare(b.item_metadata?.facilityType || "Other") ||
          (a.title || "").localeCompare(b.title || "")
      }
      return (a.title || "").localeCompare(b.title || "")
    })
  }, [facilities, facilitySearch, facilityTypeFilter, facilitySort])

  // Resolve linked facilities for a doctor (bidirectional)
  const getLinkedFacilitiesForDoctor = (doctor: any) => {
    const docFacIds: string[] = Array.isArray(doctor.item_metadata?.facility_ids) ? doctor.item_metadata.facility_ids : []
    return facilities.filter(
      (f) => docFacIds.includes(f.id) || (Array.isArray(f.item_metadata?.doctor_ids) && f.item_metadata.doctor_ids.includes(doctor.id))
    )
  }

  // Resolve linked doctors for a facility (bidirectional)
  const getLinkedDoctorsForFacility = (facility: any) => {
    const facDocIds: string[] = Array.isArray(facility.item_metadata?.doctor_ids) ? facility.item_metadata.doctor_ids : []
    return doctors.filter(
      (d) => facDocIds.includes(d.id) || (Array.isArray(d.item_metadata?.facility_ids) && d.item_metadata.facility_ids.includes(facility.id))
    )
  }

  // Doctor form state
  const [formData, setFormData] = useState({
    name: "",
    specialty: "",
    facility: "",
    facility_ids: [] as string[],
    phone: "",
    email: "",
    address: "",
    portalUrl: "",
    notes: "",
  })

  const resetForm = () => {
    setFormData({
      name: "",
      specialty: "",
      facility: "",
      facility_ids: [],
      phone: "",
      email: "",
      address: "",
      portalUrl: "",
      notes: "",
    })
    setEditingDoctor(null)
  }

  // Facility form state
  const [facilityForm, setFacilityForm] = useState({
    name: "",
    facilityType: "Clinic" as string,
    address: "",
    phone: "",
    fax: "",
    website: "",
    hours: "",
    notes: "",
    doctor_ids: [] as string[],
  })

  const resetFacilityForm = () => {
    setFacilityForm({
      name: "",
      facilityType: "Clinic",
      address: "",
      phone: "",
      fax: "",
      website: "",
      hours: "",
      notes: "",
      doctor_ids: [],
    })
    setEditingFacility(null)
  }

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name?.trim()) {
      toast.error("Doctor name is required")
      return
    }

    const cleanPortalUrl = normalizeUrl(formData.portalUrl)
    const primaryFacilityName =
      formData.facility?.trim() ||
      (formData.facility_ids.length > 0
        ? facilities.find((f) => f.id === formData.facility_ids[0])?.title || ""
        : "")

    const doctorData = {
      type: "note",
      title: formData.name.trim(),
      category: "My Doctors",
      website: cleanPortalUrl || null,
      notes: formData.notes?.trim() || null,
      item_metadata: {
        specialty: formData.specialty?.trim() || "",
        facility: primaryFacilityName,
        facility_ids: formData.facility_ids,
        phone: formData.phone?.trim() || "",
        email: formData.email?.trim() || "",
        address: formData.address?.trim() || "",
        portalUrl: cleanPortalUrl || formData.portalUrl?.trim() || "",
        notes: formData.notes?.trim() || "",
        is_doctor: true,
        custom_type: "doctor-record",
      },
    }

    try {
      if (editingDoctor) {
        const res = await updateItem(editingDoctor.id, doctorData)
        if (res === false) throw new Error("Failed to update doctor")
        upsertSharedHealthRecord({ ...editingDoctor, ...doctorData })
        toast.success("Doctor updated successfully")
      } else {
        const created = await addItem(doctorData)
        if (!created) throw new Error("Failed to add doctor")
        upsertSharedHealthRecord(created)
        toast.success("Doctor added to your list")
      }
      setShowAddModal(false)
      resetForm()
    } catch (err: any) {
      console.error("Failed to save doctor:", err)
      toast.error(err?.message || "Failed to save doctor")
    }
  }

  const handleEditDoctor = (doctor: any) => {
    const linkedIds = getLinkedFacilitiesForDoctor(doctor).map((f) => f.id)
    setEditingDoctor(doctor)
    setFormData({
      name: doctor.title || "",
      specialty: doctor.item_metadata?.specialty || "",
      facility: doctor.item_metadata?.facility || "",
      facility_ids: linkedIds,
      phone: doctor.item_metadata?.phone || "",
      email: doctor.item_metadata?.email || "",
      address: doctor.item_metadata?.address || "",
      portalUrl: doctor.item_metadata?.portalUrl || doctor.website || doctor.item_metadata?.url || "",
      notes: doctor.item_metadata?.notes || doctor.notes || "",
    })
    setShowAddModal(true)
  }

  const handleSaveFacility = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!facilityForm.name?.trim()) {
      toast.error("Facility name is required")
      return
    }

    const cleanWebsite = normalizeUrl(facilityForm.website)
    const payload = {
      type: "note",
      title: facilityForm.name.trim(),
      category: "Medical Facilities",
      website: cleanWebsite || null,
      notes: facilityForm.notes?.trim() || null,
      item_metadata: {
        facilityType: facilityForm.facilityType || "Clinic",
        address: facilityForm.address?.trim() || "",
        phone: facilityForm.phone?.trim() || "",
        fax: facilityForm.fax?.trim() || "",
        website: cleanWebsite || facilityForm.website?.trim() || "",
        hours: facilityForm.hours?.trim() || "",
        notes: facilityForm.notes?.trim() || "",
        doctor_ids: facilityForm.doctor_ids,
        is_facility: true,
        custom_type: "facility-record",
      },
    }

    try {
      if (editingFacility) {
        const res = await updateItem(editingFacility.id, payload)
        if (res === false) throw new Error("Failed to update facility")
        upsertSharedHealthRecord({ ...editingFacility, ...payload })
        toast.success("Facility updated")
      } else {
        const created = await addItem(payload)
        if (!created) throw new Error("Failed to save facility")
        upsertSharedHealthRecord(created)
        toast.success("Facility added")
      }
      setShowFacilityModal(false)
      resetFacilityForm()
    } catch (err: any) {
      toast.error(err?.message || "Failed to save facility")
    }
  }

  const handleEditFacility = (fac: any) => {
    const linkedDocIds = getLinkedDoctorsForFacility(fac).map((d) => d.id)
    setEditingFacility(fac)
    setFacilityForm({
      name: fac.title || "",
      facilityType: (fac.item_metadata?.facilityType as FacilityType) || "Clinic",
      address: fac.item_metadata?.address || "",
      phone: fac.item_metadata?.phone || "",
      fax: fac.item_metadata?.fax || "",
      website: fac.item_metadata?.website || fac.website || "",
      hours: fac.item_metadata?.hours || "",
      notes: fac.item_metadata?.notes || fac.notes || "",
      doctor_ids: linkedDocIds,
    })
    setShowFacilityModal(true)
  }

  // One-time import: create facilities from existing doctors' facility text (case-insensitive dedupe)
  const handleImportFacilitiesFromDoctors = async () => {
    setImportingFacilities(true)
    try {
      const existingByName = new Map<string, any>()
      for (const f of facilities) {
        if (f.title?.trim()) existingByName.set(f.title.trim().toLowerCase(), f)
      }

      let createdCount = 0
      let linkedCount = 0

      // Group doctors by normalized facility name
      const grouped = new Map<string, { displayName: string; doctors: any[] }>()
      for (const dr of doctors) {
        const rawFac = (dr.item_metadata?.facility || "").trim()
        if (!rawFac || rawFac.toLowerCase() === "independent clinic") continue
        const key = rawFac.toLowerCase()
        if (!grouped.has(key)) {
          grouped.set(key, { displayName: rawFac, doctors: [dr] })
        } else {
          grouped.get(key)!.doctors.push(dr)
        }
      }

      if (grouped.size === 0) {
        toast.info("No doctor facility names found to import.")
        setImportingFacilities(false)
        return
      }

      for (const [key, group] of grouped.entries()) {
        const existing = existingByName.get(key)
        const docIds = group.doctors.map((d) => d.id)

        if (existing) {
          const prevDocIds: string[] = Array.isArray(existing.item_metadata?.doctor_ids)
            ? existing.item_metadata.doctor_ids
            : []
          const mergedIds = Array.from(new Set([...prevDocIds, ...docIds]))
          if (mergedIds.length !== prevDocIds.length) {
            const updatedMeta = { ...existing.item_metadata, doctor_ids: mergedIds }
            await updateItem(existing.id, { item_metadata: updatedMeta })
            upsertSharedHealthRecord({ ...existing, item_metadata: updatedMeta })
            linkedCount += mergedIds.length - prevDocIds.length
          }
        } else {
          const sampleDoc = group.doctors[0]
          const created = await addItem({
            type: "note",
            title: group.displayName,
            category: "Medical Facilities",
            item_metadata: {
              facilityType: group.displayName.toLowerCase().includes("hospital")
                ? "Hospital"
                : group.displayName.toLowerCase().includes("pharmacy")
                ? "Pharmacy"
                : "Clinic",
              address: sampleDoc.item_metadata?.address || "",
              phone: sampleDoc.item_metadata?.phone || "",
              fax: "",
              website: "",
              hours: "",
              notes: "",
              doctor_ids: docIds,
              is_facility: true,
              custom_type: "facility-record",
            },
          })
          if (created) {
            upsertSharedHealthRecord(created)
            existingByName.set(key, created)
            createdCount++
            linkedCount += docIds.length
          }
        }
      }

      toast.success(`Imported ${createdCount} new facilities and linked ${linkedCount} doctor connection(s).`)
    } catch (err: any) {
      toast.error(err?.message || "Failed to import facilities")
    } finally {
      setImportingFacilities(false)
    }
  }

  const anyDocSectionOpen = docSections.summary || docSections.doctors || docSections.facilities

  return (
    <div className={`px-4 md:px-8 pb-8 space-y-3 animate-in fade-in duration-300 ${theme === "light" ? "text-gray-900" : "text-white"}`}>
      {/* Row 1: Compact Header (mirrors Appointments page) */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl font-bold text-blue-300 leading-tight">My Doctors</h1>
          <p className="text-xs text-gray-400">
            Directory of doctors, specialists, medical facilities, and provider correspondence
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <CollapseAllToggle
            allExpanded={anyDocSectionOpen}
            onToggle={() => {
              const nextOpen = !anyDocSectionOpen
              updateDocSections(() => ({ summary: nextOpen, doctors: nextOpen, facilities: nextOpen }))
              updateExpandedFacilities(() => {
                const next: Record<string, boolean> = {}
                if (nextOpen) {
                  for (const f of facilities) next[f.id] = true
                }
                return next
              })
            }}
          />
          <ShowArchivedToggle
            showArchived={showArchivedDoctors}
            archivedCount={countArchivedRecords(allDoctors)}
            onToggle={() => setShowArchivedDoctors((v) => !v)}
          />
          <HealthTooltip content="Open Master Correspondence Log across all doctors and facilities">
            <button
              type="button"
              onClick={() =>
                setCorrespondenceModal({
                  open: true,
                  mode: "master",
                  provider: null,
                  openForm: false,
                  highlightId: null,
                })
              }
              className="h-8 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
              <span>Master Log</span>
              {correspondenceEntries.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-cyan-500/25 text-cyan-200 text-[10px] font-bold">
                  {correspondenceEntries.length}
                </span>
              )}
              {openCorrespondenceFollowUps.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-200 border border-amber-500/40 text-[10px] font-bold">
                  {openCorrespondenceFollowUps.length} open
                </span>
              )}
            </button>
          </HealthTooltip>
          <HealthTooltip content="Add a hospital, clinic, lab, imaging center, or pharmacy">
            <button
              type="button"
              onClick={() => {
                resetFacilityForm()
                setShowFacilityModal(true)
              }}
              className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-gray-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Building2 className="h-3.5 w-3.5 text-teal-400" />
              <span>Add Facility</span>
            </button>
          </HealthTooltip>
          <HealthTooltip content="Add a new doctor, specialist, or care provider">
            <button
              type="button"
              onClick={() => {
                resetForm()
                setShowAddModal(true)
              }}
              className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Provider</span>
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* 1. Collapsible Summary Cards (FIRST — mirrors Appointments) */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
        <button
          type="button"
          onClick={() => updateDocSections((p) => ({ ...p, summary: !p.summary }))}
          aria-expanded={docSections.summary}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-300">
            {docSections.summary ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
            Summary
          </span>
          <span className="text-[11px] text-gray-400">
            {doctors.length} doctors · {facilities.length} facilities · {openCorrespondenceFollowUps.length} open follow-ups
          </span>
        </button>
        {docSections.summary && (
          <div className="px-3 pb-3 pt-1 grid grid-cols-3 gap-2.5">
            <div className="px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/25">
              <div className="text-lg md:text-xl font-bold text-blue-400 leading-tight">{doctors.length}</div>
              <div className="text-[10px] text-gray-400 uppercase tracking-wider">Doctors</div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-teal-500/10 border border-teal-500/25">
              <div className="text-lg md:text-xl font-bold text-teal-400 leading-tight">{facilities.length}</div>
              <div className="text-[10px] text-gray-400 uppercase tracking-wider">Facilities</div>
            </div>
            <button
              type="button"
              onClick={() =>
                setCorrespondenceModal({
                  open: true,
                  mode: "master",
                  provider: null,
                  openForm: false,
                  highlightId: null,
                })
              }
              className="text-left px-3 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/25 transition-colors cursor-pointer"
            >
              <div className="text-lg md:text-xl font-bold text-amber-400 leading-tight">
                {openCorrespondenceFollowUps.length}
              </div>
              <div className="text-[10px] text-gray-400 uppercase tracking-wider">Open Follow-Ups</div>
            </button>
          </div>
        )}
      </div>

      {/* 2. Collapsible Doctors Section (Search + Filters + Compact Cards) */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
        <button
          type="button"
          onClick={() => updateDocSections((p) => ({ ...p, doctors: !p.doctors }))}
          aria-expanded={docSections.doctors}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-300">
            {docSections.doctors ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
            Doctors ({filteredDoctors.length})
          </span>
          <span className="text-[11px] text-gray-500">
            {specialtyFilter === "all" ? "All specialties" : specialtyFilter}
          </span>
        </button>

        {docSections.doctors && (
          <div className="px-3 pb-3 pt-2 space-y-3 border-t border-white/5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search doctors by name, specialty, or facility..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 bg-[#1e1e1e] border border-white/10 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {distinctSpecialties.length > 0 && (
                <select
                  aria-label="Filter by specialty"
                  value={specialtyFilter}
                  onChange={(e) => setSpecialtyFilter(e.target.value)}
                  className="h-9 px-2.5 bg-[#1e1e1e] border border-white/10 rounded-lg text-xs text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="all">Specialty: All</option>
                  {distinctSpecialties.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>

            <div
              className="grid gap-3"
              style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
            >
              {filteredDoctors.length === 0 ? (
                <div className="col-span-full py-10 text-center bg-black/20 rounded-xl border border-dashed border-white/10">
                  <Users className="h-10 w-10 text-gray-700 mx-auto mb-2" />
                  <p className="text-gray-500 text-sm italic">No providers found.</p>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="mt-2 text-blue-400 hover:text-blue-300 font-semibold text-xs underline cursor-pointer"
                  >
                    Add your first doctor
                  </button>
                </div>
              ) : (
                filteredDoctors.map((dr) => {
                  const linkedFacs = getLinkedFacilitiesForDoctor(dr)
                  return (
                    <div
                      key={dr.id}
                      className={`group p-3.5 rounded-xl border transition-all relative overflow-hidden ${
                        theme === "light"
                          ? "bg-white border-gray-200"
                          : "bg-[#1a1a1a] border-white/10 hover:border-blue-500/35"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2.5">
                        <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 shrink-0">
                          <Stethoscope className="h-4 w-4" />
                        </div>
                        <div className="flex gap-1">
                          <HealthTooltip content="Edit provider">
                            <button
                              type="button"
                              onClick={() => handleEditDoctor(dr)}
                              aria-label={`Edit ${dr.title}`}
                              className="h-7 w-7 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-blue-400 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </HealthTooltip>
                          <ArchiveActionButton
                            item={dr}
                            kind="doctor"
                            allRecords={effectiveRecords}
                            updateItem={updateItem}
                            compact
                          />
                          <HealthTooltip content="Delete provider">
                            <button
                              type="button"
                              onClick={async () => {
                                if (confirm("Delete this provider?")) {
                                  await deleteItem(dr.id)
                                  removeSharedHealthRecord(dr.id)
                                  toast.success("Provider deleted")
                                }
                              }}
                              aria-label={`Delete ${dr.title}`}
                              className="h-7 w-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-gray-400 hover:text-rose-400 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                      </div>
                    </div>

                    <div className="mb-4">
                      <h3
                        onClick={() => handleEditDoctor(dr)}
                        className="text-xl font-black uppercase tracking-tighter group-hover:text-rose-400 transition-colors leading-tight truncate cursor-pointer"
                        title="Tap to edit provider"
                      >
                        {dr.title}
                      </h3>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-black uppercase text-rose-500/80 tracking-widest">
                          {dr.item_metadata?.specialty || "General Medicine"}
                        </span>
                        <div className="h-1 w-1 rounded-full bg-white/20" />
                        <span className="text-[10px] uppercase font-bold text-gray-500 truncate">
                          {linkedFacs[0]?.title || dr.item_metadata?.facility || "Independent Clinic"}
                        </span>
                      </div>
                    </div>

                    {/* Tappable Linked Facilities */}
                    {linkedFacs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {linkedFacs.map((fac) => (
                          <button
                            key={fac.id}
                            type="button"
                            onClick={() => {
                              setSubTab("facilities")
                              setFacilitySearch(fac.title || "")
                              setExpandedFacilities((prev) => ({ ...prev, [fac.id]: true }))
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/25 text-[11px] font-semibold transition-colors cursor-pointer"
                            title="View facility"
                          >
                            <Building2 className="h-3 w-3" />
                            <span className="truncate max-w-[160px]">{fac.title}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="space-y-4">
                      <div className="space-y-2">
                        {dr.item_metadata?.phone && (
                          <a
                            href={`tel:${dr.item_metadata.phone.replace(/[^0-9+]/g, "")}`}
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-3 text-sm text-gray-300 hover:text-rose-400 transition-colors group/item"
                          >
                            <div className="p-1.5 rounded-lg bg-white/5 group-hover/item:bg-rose-500/10 transition-colors">
                              <Phone className="h-3.5 w-3.5" />
                            </div>
                            <span className="font-medium">{dr.item_metadata.phone}</span>
                          </a>
                        )}
                        {dr.item_metadata?.email && (
                          <a
                            href={`mailto:${dr.item_metadata.email.trim()}`}
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-3 text-sm text-gray-300 hover:text-rose-400 transition-colors group/item"
                          >
                            <div className="p-1.5 rounded-lg bg-white/5 group-hover/item:bg-rose-500/10 transition-colors">
                              <Mail className="h-3.5 w-3.5" />
                            </div>
                            <span className="font-medium truncate">{dr.item_metadata.email}</span>
                          </a>
                        )}
                        {dr.item_metadata?.address && (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dr.item_metadata.address)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-3 text-sm text-gray-300 hover:text-rose-400 transition-colors group/item"
                          >
                            <div className="p-1.5 rounded-lg bg-white/5 group-hover/item:bg-rose-500/10 transition-colors shrink-0">
                              <MapPin className="h-3.5 w-3.5" />
                            </div>
                            <span className="font-medium text-xs leading-relaxed">{dr.item_metadata.address}</span>
                          </a>
                        )}
                      </div>

                      {(() => {
                        const portalUrl = normalizeUrl(dr.item_metadata?.portalUrl || dr.website || dr.item_metadata?.url)
                        const notes = dr.item_metadata?.notes || dr.notes
                        if (!notes && !portalUrl) return null

                        return (
                          <div className="pt-4 border-t border-white/5 space-y-3">
                            {notes && <p className="text-xs text-gray-500 italic line-clamp-2">&ldquo;{notes}&rdquo;</p>}
                            {portalUrl && (
                              <a
                                href={portalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center justify-between p-3 rounded-2xl bg-white/5 hover:bg-rose-500/10 border border-white/5 hover:border-rose-500/20 transition-all group/portal cursor-pointer"
                              >
                                <span className="text-[10px] font-black uppercase tracking-widest text-gray-400 group-hover/portal:text-rose-400">
                                  Patient Portal
                                </span>
                                <ExternalLink className="h-3.5 w-3.5 text-gray-400 group-hover/portal:text-rose-400 transition-colors" />
                              </a>
                            )}
                          </div>
                        )
                      })()}

                      {/* Correspondence Log Bar */}
                      {(() => {
                        const stats = getProviderCorrespondenceStats(correspondenceEntries, dr.id, dr.title)
                        const providerRef: CorrespondenceProviderRef = {
                          id: dr.id,
                          name: dr.title || "Provider",
                          type: "doctor",
                          phone: dr.item_metadata?.phone || "",
                        }
                        return (
                          <div className="pt-3 border-t border-white/5 space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <HealthTooltip content="View all logged calls, messages, and follow-ups with this provider">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setCorrespondenceModal({
                                      open: true,
                                      mode: "provider",
                                      provider: providerRef,
                                      openForm: false,
                                      highlightId: null,
                                    })
                                  }}
                                  className="flex-1 min-w-[140px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 text-cyan-200 text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
                                    Correspondence
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/25 text-[10px] font-black">
                                    {stats.count}
                                  </span>
                                </button>
                              </HealthTooltip>
                              <HealthTooltip content="Quickly log a new call, portal message, or note with this provider">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setCorrespondenceModal({
                                      open: true,
                                      mode: "provider",
                                      provider: providerRef,
                                      openForm: true,
                                      highlightId: null,
                                    })
                                  }}
                                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5 text-cyan-400" /> Log contact
                                </button>
                              </HealthTooltip>
                            </div>
                            {(stats.lastContactDate || stats.openFollowUpsCount > 0) && (
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-0.5">
                                {stats.lastContactDate ? (
                                  <span className="text-gray-400">
                                    Last contact: <span className="text-gray-200 font-semibold">{formatLocalMmDdYyyy(stats.lastContactDate)}</span>
                                  </span>
                                ) : (
                                  <span />
                                )}
                                {stats.openFollowUpsCount > 0 && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/35 text-[10px] font-black">
                                    {stats.openFollowUpsCount} open follow-up{stats.openFollowUpsCount === 1 ? "" : "s"}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                  </div>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Collapsible Facilities Section (BELOW Doctors, collapsed by default) */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
        <button
          type="button"
          onClick={() => updateDocSections((p) => ({ ...p, facilities: !p.facilities }))}
          aria-expanded={docSections.facilities}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-300">
            {docSections.facilities ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
            Medical Facilities ({facilities.length})
          </span>
          <span className="text-[11px] text-gray-500">Hospitals, clinics, labs &amp; pharmacies</span>
        </button>

        {docSections.facilities && (
          <div className="px-3 pb-3 pt-2 space-y-3 border-t border-white/5">
          {/* Toolbar: Search, Type Filter, Sort, One-Time Import */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="flex flex-col sm:flex-row gap-2 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                <input
                  type="text"
                  placeholder="Search facilities, type, address..."
                  value={facilitySearch}
                  onChange={(e) => setFacilitySearch(e.target.value)}
                  className="w-full py-2.5 pl-10 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-teal-500"
                />
              </div>
              <select
                value={facilityTypeFilter}
                onChange={(e) => setFacilityTypeFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-[#1a1a1a] border border-white/10 text-xs font-semibold text-gray-200 focus:outline-none focus:border-teal-500"
              >
                <option value="all">All Types</option>
                {FACILITY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={facilitySort}
                onChange={(e) => setFacilitySort(e.target.value as any)}
                className="px-3 py-2.5 rounded-xl bg-[#1a1a1a] border border-white/10 text-xs font-semibold text-gray-200 focus:outline-none focus:border-teal-500"
              >
                <option value="name_asc">Name A-Z</option>
                <option value="newest">Newest</option>
                <option value="type">Type</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {filteredFacilities.length > 0 && (
                <CollapseAllToggle
                  allExpanded={filteredFacilities.some((f) => expandedFacilities[f.id] === true)}
                  onToggle={() => {
                    const anyOpen = filteredFacilities.some((f) => expandedFacilities[f.id] === true)
                    updateExpandedFacilities(() => {
                      const next: Record<string, boolean> = {}
                      if (!anyOpen) {
                        for (const f of filteredFacilities) next[f.id] = true
                      }
                      return next
                    })
                  }}
                />
              )}
              <HealthTooltip content="Automatically build facility records from hospital/clinic names already entered on your doctors and link them together">
                <button
                  type="button"
                  disabled={importingFacilities}
                  onClick={handleImportFacilitiesFromDoctors}
                  className="px-4 py-2.5 rounded-xl bg-teal-600/20 hover:bg-teal-600/30 text-teal-300 border border-teal-500/30 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Sparkles className="h-4 w-4" />
                  {importingFacilities ? "Importing..." : "Create facilities from existing doctors"}
                </button>
              </HealthTooltip>
            </div>
          </div>

          {/* Facilities Collapsed List */}
          <div className="space-y-2.5">
            {filteredFacilities.length === 0 ? (
              <div className="py-16 text-center border-2 border-dashed border-white/10 rounded-2xl">
                <Building2 className="h-12 w-12 text-gray-700 mx-auto mb-3 opacity-30" />
                <p className="text-gray-400 text-sm">No facilities found.</p>
                <button
                  type="button"
                  onClick={() => {
                    resetFacilityForm()
                    setShowFacilityModal(true)
                  }}
                  className="mt-3 text-teal-400 hover:text-teal-300 font-bold text-xs uppercase underline"
                >
                  Add your first facility
                </button>
              </div>
            ) : (
              filteredFacilities.map((fac) => {
                const isExpanded = expandedFacilities[fac.id] === true
                const meta = fac.item_metadata || {}
                const linkedDocs = getLinkedDoctorsForFacility(fac)
                const websiteUrl = normalizeUrl(meta.website || fac.website)

                return (
                  <div
                    key={fac.id}
                    className="rounded-2xl bg-[#1a1a1a] border border-white/10 overflow-hidden transition-all"
                  >
                    {/* Collapsed compact bar */}
                    <div
                      onClick={() =>
                        updateExpandedFacilities((prev) => ({ ...prev, [fac.id]: !isExpanded }))
                      }
                      className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.02] select-none"
                    >
                      <div className="flex items-center gap-2.5 flex-1 min-w-0">
                        <Building2 className="h-4 w-4 text-teal-400 shrink-0" />
                        <span className="text-sm font-bold text-white truncate">{fac.title}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-teal-500/15 text-teal-300 border border-teal-500/25 shrink-0">
                          {meta.facilityType || "Clinic"}
                        </span>
                        {linkedDocs.length > 0 && (
                          <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/5 text-gray-300 shrink-0">
                            {linkedDocs.length} {linkedDocs.length === 1 ? "doctor" : "doctors"}
                          </span>
                        )}
                        {meta.phone && (
                          <span className="hidden md:inline text-xs text-gray-400 truncate">
                            &bull; {meta.phone}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {(() => {
                          const fStats = getProviderCorrespondenceStats(correspondenceEntries, fac.id, fac.title)
                          const facRef: CorrespondenceProviderRef = {
                            id: fac.id,
                            name: fac.title || "Facility",
                            type: "facility",
                            phone: meta.phone || "",
                          }
                          return (
                            <>
                              <HealthTooltip
                                content={
                                  fStats.lastContactDate
                                    ? `Correspondence (${fStats.count}) • Last contact ${formatLocalMmDdYyyy(fStats.lastContactDate)}`
                                    : "View correspondence log for this facility"
                                }
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setCorrespondenceModal({
                                      open: true,
                                      mode: "provider",
                                      provider: facRef,
                                      openForm: false,
                                      highlightId: null,
                                    })
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 text-cyan-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <MessageSquare className="h-3 w-3 text-cyan-400" />
                                  <span className="hidden sm:inline">Correspondence</span>
                                  <span className="px-1 rounded bg-cyan-500/25 text-[10px] font-black">
                                    {fStats.count}
                                  </span>
                                  {fStats.lastContactDate && (
                                    <span className="hidden lg:inline text-[10px] text-gray-300 font-normal">
                                      · {formatLocalMmDdYyyy(fStats.lastContactDate)}
                                    </span>
                                  )}
                                  {fStats.openFollowUpsCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/35 text-[9px] font-black">
                                      {fStats.openFollowUpsCount} open follow-up{fStats.openFollowUpsCount === 1 ? "" : "s"}
                                    </span>
                                  )}
                                </button>
                              </HealthTooltip>
                              <HealthTooltip content="Log a new contact with this facility">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setCorrespondenceModal({
                                      open: true,
                                      mode: "provider",
                                      provider: facRef,
                                      openForm: true,
                                      highlightId: null,
                                    })
                                  }}
                                  className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3 text-cyan-400" />
                                  <span className="hidden md:inline">Log contact</span>
                                </button>
                              </HealthTooltip>
                            </>
                          )
                        })()}
                        <HealthTooltip content="Edit facility">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleEditFacility(fac)
                            }}
                            aria-label={`Edit ${fac.title}`}
                            className="p-1.5 rounded-lg hover:bg-teal-500/20 text-gray-400 hover:text-teal-300 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                        <HealthTooltip content="Delete facility">
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation()
                              if (confirm(`Delete ${fac.title}?`)) {
                                await deleteItem(fac.id)
                                removeSharedHealthRecord(fac.id)
                                toast.success("Facility deleted")
                              }
                            }}
                            aria-label={`Delete ${fac.title}`}
                            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </HealthTooltip>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-gray-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-gray-400" />
                        )}
                      </div>
                    </div>

                    {/* Expanded details */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-3 border-t border-white/10 space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {meta.address && (
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(meta.address)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 text-gray-300 hover:text-teal-300"
                            >
                              <MapPin className="h-3.5 w-3.5 text-teal-400 shrink-0" />
                              <span>{meta.address}</span>
                            </a>
                          )}
                          {meta.phone && (
                            <a
                              href={`tel:${meta.phone.replace(/[^0-9+]/g, "")}`}
                              className="flex items-center gap-2 text-gray-300 hover:text-teal-300"
                            >
                              <Phone className="h-3.5 w-3.5 text-teal-400 shrink-0" />
                              <span>{meta.phone}</span>
                            </a>
                          )}
                          {meta.fax && (
                            <div className="flex items-center gap-2 text-gray-300">
                              <Printer className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                              <span>Fax: {meta.fax}</span>
                            </div>
                          )}
                          {meta.hours && (
                            <div className="flex items-center gap-2 text-gray-300">
                              <Clock className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                              <span>{meta.hours}</span>
                            </div>
                          )}
                          {websiteUrl && (
                            <a
                              href={websiteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 text-blue-400 hover:text-blue-300"
                            >
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{meta.website || fac.website}</span>
                            </a>
                          )}
                        </div>

                        {meta.notes && (
                          <p className="text-gray-400 italic leading-relaxed">{meta.notes}</p>
                        )}

                        {linkedDocs.length > 0 && (
                          <div className="pt-2 border-t border-white/5 space-y-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                              Linked Doctors
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {linkedDocs.map((doc) => (
                                <button
                                  key={doc.id}
                                  type="button"
                                  onClick={() => {
                                    setSubTab("doctors")
                                    setSearchQuery(doc.title || "")
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Stethoscope className="h-3 w-3" />
                                  <span>{doc.title}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
          </div>
        )}
      </div>

      {/* ==================== ADD / EDIT DOCTOR MODAL ==================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setShowAddModal(false)} />
          <div
            className={`relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[2.5rem] p-8 shadow-2xl animate-in zoom-in-95 duration-200 ${
              theme === "light" ? "bg-white" : "bg-[#1a1a1a] border border-white/10"
            }`}
          >
            <h2 className="text-2xl font-black uppercase tracking-tighter mb-6 flex items-center gap-3">
              <div className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
                <Users className="h-6 w-6" />
              </div>
              {editingDoctor ? "Update Provider" : "Add New Provider"}
            </h2>

            <form onSubmit={handleSaveDoctor} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Full Name</label>
                  <input
                    autoFocus
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Dr. John Smith"
                    className={`w-full p-4 rounded-2xl border ${theme === "light" ? "bg-gray-100" : "bg-white/5 border-white/10"} focus:ring-2 focus:ring-rose-500 outline-none`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Specialty</label>
                  <FieldSuggestionInput
                    name="doctor-specialty"
                    required
                    value={formData.specialty}
                    onChange={(val) => setFormData({ ...formData, specialty: val })}
                    suggestions={healthSuggestions.specialties}
                    placeholder="e.g. Cardiologist"
                    inputClassName={`w-full p-4 pr-10 rounded-2xl border ${theme === "light" ? "bg-gray-100 text-gray-900" : "bg-white/5 border-white/10 text-white"} focus:ring-2 focus:ring-rose-500 outline-none`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Primary Facility / Hospital</label>
                <FieldSuggestionInput
                  name="doctor-facility"
                  value={formData.facility}
                  onChange={(val) => setFormData({ ...formData, facility: val })}
                  suggestions={healthSuggestions.locations}
                  placeholder="e.g. City General Hospital"
                  icon={<Building2 className="h-5 w-5 opacity-50" />}
                  inputClassName={`w-full p-4 pr-10 rounded-2xl border ${theme === "light" ? "bg-gray-100 text-gray-900" : "bg-white/5 border-white/10 text-white"} focus:ring-2 focus:ring-rose-500 outline-none`}
                />
              </div>

              {/* Multi-select Linked Facilities */}
              {facilities.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">
                    Linked Facilities (Select 0, 1 or many)
                  </label>
                  <div className="flex flex-wrap gap-1.5 p-3 rounded-2xl bg-white/5 border border-white/10 max-h-32 overflow-y-auto">
                    {facilities.map((fac) => {
                      const selected = formData.facility_ids.includes(fac.id)
                      return (
                        <button
                          key={fac.id}
                          type="button"
                          onClick={() =>
                            setFormData((prev) => ({
                              ...prev,
                              facility_ids: selected
                                ? prev.facility_ids.filter((id) => id !== fac.id)
                                : [...prev.facility_ids, fac.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            selected
                              ? "bg-teal-600 text-white"
                              : "bg-white/5 text-gray-300 hover:bg-white/10"
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                          <span>{fac.title}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Phone Number</label>
                  <input
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+1 (555) 000-0000"
                    className={`w-full p-4 rounded-2xl border ${theme === "light" ? "bg-gray-100" : "bg-white/5 border-white/10"} focus:ring-2 focus:ring-rose-500 outline-none`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="dr@example.com"
                    className={`w-full p-4 rounded-2xl border ${theme === "light" ? "bg-gray-100" : "bg-white/5 border-white/10"} focus:ring-2 focus:ring-rose-500 outline-none`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Practice Location</label>
                <input
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="123 Hospital Way, Suite 400"
                  className={`w-full p-4 rounded-2xl border ${theme === "light" ? "bg-gray-100" : "bg-white/5 border-white/10"} focus:ring-2 focus:ring-rose-500 outline-none`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Portal URL</label>
                <input
                  type="url"
                  value={formData.portalUrl}
                  onChange={(e) => setFormData({ ...formData, portalUrl: e.target.value })}
                  placeholder="https://..."
                  className={`w-full p-4 rounded-2xl border ${theme === "light" ? "bg-gray-100" : "bg-white/5 border-white/10"} focus:ring-2 focus:ring-rose-500 outline-none`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 ml-1">Notes / Instructions</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Office hours, preferred contact method, etc."
                  className={`w-full p-4 rounded-2xl border ${theme === "light" ? "bg-gray-100" : "bg-white/5 border-white/10"} focus:ring-2 focus:ring-rose-500 outline-none min-h-[100px]`}
                />
              </div>

              <div className="flex gap-4 pt-4">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-4 font-black uppercase tracking-widest text-gray-500 hover:text-white transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-2 py-4 rounded-[2rem] bg-rose-600 hover:bg-rose-500 text-white font-black uppercase tracking-widest shadow-xl shadow-rose-500/30 transition-all active:scale-95"
                >
                  {editingDoctor ? "Update Provider" : "Confirm Provider"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD / EDIT FACILITY MODAL ==================== */}
      {showFacilityModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setShowFacilityModal(false)} />
          <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 md:p-8 bg-[#1a1a1a] border border-white/10 shadow-2xl text-white">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-teal-500/15 text-teal-400">
                  <Building2 className="h-5 w-5" />
                </div>
                {editingFacility ? "Edit Medical Facility" : "Add Medical Facility"}
              </h2>
              <button
                type="button"
                onClick={() => setShowFacilityModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFacility} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Facility Name *</label>
                  <input
                    autoFocus
                    required
                    value={facilityForm.name}
                    onChange={(e) => setFacilityForm({ ...facilityForm, name: e.target.value })}
                    placeholder="e.g. Mass General Hospital"
                    className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <SmartSelect
                    fieldKey="facility_type"
                    label="Type"
                    value={facilityForm.facilityType}
                    onChange={(val) => setFacilityForm({ ...facilityForm, facilityType: val })}
                    previousValues={facilities.map((f) => f.item_metadata?.facilityType)}
                    placeholder="Select facility type..."
                    triggerClassName="w-full p-3.5 rounded-xl bg-[#242424] border border-white/10 text-sm text-white focus:border-teal-500 outline-none flex items-center justify-between gap-2 text-left"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Address</label>
                <input
                  value={facilityForm.address}
                  onChange={(e) => setFacilityForm({ ...facilityForm, address: e.target.value })}
                  placeholder="123 Medical Center Blvd, Suite 200"
                  className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Phone</label>
                  <input
                    value={facilityForm.phone}
                    onChange={(e) => setFacilityForm({ ...facilityForm, phone: e.target.value })}
                    placeholder="(555) 123-4567"
                    className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Fax</label>
                  <input
                    value={facilityForm.fax}
                    onChange={(e) => setFacilityForm({ ...facilityForm, fax: e.target.value })}
                    placeholder="(555) 123-4568"
                    className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Website / Portal URL</label>
                  <input
                    value={facilityForm.website}
                    onChange={(e) => setFacilityForm({ ...facilityForm, website: e.target.value })}
                    placeholder="https://..."
                    className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Hours</label>
                  <input
                    value={facilityForm.hours}
                    onChange={(e) => setFacilityForm({ ...facilityForm, hours: e.target.value })}
                    placeholder="Mon–Fri 8am–5pm"
                    className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                  />
                </div>
              </div>

              {/* Multi-select Linked Doctors (0, 1 or many) */}
              {doctors.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">
                    Linked Doctors (Optional — 0, 1 or many)
                  </label>
                  <div className="flex flex-wrap gap-1.5 p-3 rounded-xl bg-white/5 border border-white/10 max-h-32 overflow-y-auto">
                    {doctors.map((doc) => {
                      const selected = facilityForm.doctor_ids.includes(doc.id)
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() =>
                            setFacilityForm((prev) => ({
                              ...prev,
                              doctor_ids: selected
                                ? prev.doctor_ids.filter((id) => id !== doc.id)
                                : [...prev.doctor_ids, doc.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            selected
                              ? "bg-rose-600 text-white"
                              : "bg-white/5 text-gray-300 hover:bg-white/10"
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                          <span>{doc.title}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Notes</label>
                <textarea
                  rows={3}
                  value={facilityForm.notes}
                  onChange={(e) => setFacilityForm({ ...facilityForm, notes: e.target.value })}
                  placeholder="Parking, check-in desk, lab floor..."
                  className="w-full p-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:border-teal-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowFacilityModal(false)}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold uppercase shadow-lg shadow-teal-600/25"
                >
                  {editingFacility ? "Update Facility" : "Save Facility"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shared Correspondence Log Modal (Provider & Master views) */}
      <CorrespondenceLogModal
        isOpen={correspondenceModal.open}
        onClose={() => {
          setCorrespondenceModal((prev) => ({ ...prev, open: false }))
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href)
            if (url.searchParams.has("correspondence") || url.searchParams.has("corrId")) {
              url.searchParams.delete("correspondence")
              url.searchParams.delete("corrId")
              window.history.replaceState({}, "", url.pathname + url.search)
            }
          }
        }}
        mode={correspondenceModal.mode}
        provider={correspondenceModal.provider}
        initialOpenForm={correspondenceModal.openForm}
        initialHighlightId={correspondenceModal.highlightId}
        records={effectiveRecords}
        doctors={doctors}
        facilities={facilities}
        addItem={addItem}
        updateItem={updateItem}
        deleteItem={deleteItem}
      />
    </div>
  )
}
