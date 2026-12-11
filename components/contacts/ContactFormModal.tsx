"use client"

import React, { useState, useEffect } from "react"
import {
  X,
  Plus,
  Trash2,
  Star,
  Upload,
  ChevronDown,
  ChevronUp,
  User,
  Building2,
} from "lucide-react"
import { toast } from "sonner"
import {
  compressContactPhoto,
  formatBirthdayDisplay,
  getBirthdayNoYearFromOtherDates,
  getVisibleOtherDates,
  hasPersonOrBusinessName,
  type ContactAddress,
  type ContactCategory,
  type ContactDraft,
  type ContactFull,
  type ContactType,
  type LabeledValue,
} from "@/lib/contacts-types"

interface ContactFormModalProps {
  open: boolean
  initial?: ContactFull | null
  categories: ContactCategory[]
  onClose: () => void
  onSave: (draft: ContactDraft, existingId?: string) => Promise<void>
  onQuickCreateCategory?: (name: string) => Promise<ContactCategory | null>
}

const PHONE_LABELS = ["Mobile", "Home", "Work", "Main", "Fax", "Other"]
const EMAIL_LABELS = ["Personal", "Work", "Other"]
const ADDRESS_LABELS = ["Home", "Work", "Other"]
const WEBSITE_LABELS = ["Website", "Work", "LinkedIn", "Other"]
const MONTHS = [
  { val: "01", label: "Jan" },
  { val: "02", label: "Feb" },
  { val: "03", label: "Mar" },
  { val: "04", label: "Apr" },
  { val: "05", label: "May" },
  { val: "06", label: "Jun" },
  { val: "07", label: "Jul" },
  { val: "08", label: "Aug" },
  { val: "09", label: "Sep" },
  { val: "10", label: "Oct" },
  { val: "11", label: "Nov" },
  { val: "12", label: "Dec" },
]

function emptyDraft(): ContactDraft {
  return {
    contact_type: "personal",
    prefix: "",
    first_name: "",
    middle_name: "",
    last_name: "",
    suffix: "",
    phonetic_first: "",
    phonetic_middle: "",
    phonetic_last: "",
    nickname: "",
    file_as: "",
    company: "",
    job_title: "",
    department: "",
    photo_thumb: null,
    phones: [{ label: "Mobile", value: "" }],
    emails: [{ label: "Personal", value: "" }],
    addresses: [],
    websites: [],
    birthday: null,
    birthday_no_year: null,
    other_dates: [],
    relationships: [],
    custom_fields: [],
    notes: "",
    category_ids: [],
    is_favorite: false,
  }
}

export default function ContactFormModal({
  open,
  initial,
  categories,
  onClose,
  onSave,
  onQuickCreateCategory,
}: ContactFormModalProps) {
  const [draft, setDraft] = useState<ContactDraft>(emptyDraft)
  const [showMore, setShowMore] = useState(false)
  const [bdayNoYear, setBdayNoYear] = useState(false)
  const [bdayYear, setBdayYear] = useState("")
  const [bdayMonth, setBdayMonth] = useState("")
  const [bdayDay, setBdayDay] = useState("")
  const [saving, setSaving] = useState(false)
  const [newCatName, setNewCatName] = useState("")
  const [photoBytes, setPhotoBytes] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    if (initial) {
      const noYear = getBirthdayNoYearFromOtherDates(initial.other_dates)
      const bday = formatBirthdayDisplay(initial.birthday, initial.other_dates, noYear)
      setBdayNoYear(!bday.hasYear && Boolean(bday.month && bday.day))
      setBdayYear(bday.year)
      setBdayMonth(bday.month)
      setBdayDay(bday.day)

      setDraft({
        contact_type: initial.contact_type || "personal",
        prefix: initial.prefix || "",
        first_name: initial.first_name || "",
        middle_name: initial.middle_name || "",
        last_name: initial.last_name || "",
        suffix: initial.suffix || "",
        phonetic_first: initial.phonetic_first || "",
        phonetic_middle: initial.phonetic_middle || "",
        phonetic_last: initial.phonetic_last || "",
        nickname: initial.nickname || "",
        file_as: initial.file_as || "",
        company: initial.company || "",
        job_title: initial.job_title || "",
        department: initial.department || "",
        photo_thumb: initial.photo_thumb || null,
        phones: initial.phones?.length ? initial.phones : [{ label: "Mobile", value: "" }],
        emails: initial.emails?.length ? initial.emails : [{ label: "Personal", value: "" }],
        addresses: initial.addresses || [],
        websites: initial.websites || [],
        birthday: initial.birthday || null,
        birthday_no_year: noYear,
        other_dates: getVisibleOtherDates(initial.other_dates),
        relationships: initial.relationships || [],
        custom_fields: initial.custom_fields || [],
        notes: initial.notes || "",
        category_ids: initial.category_ids || [],
        is_favorite: Boolean(initial.is_favorite),
      })
      setPhotoBytes(initial.photo_thumb ? initial.photo_thumb.length : null)
      const hasExtra = Boolean(
        initial.prefix ||
          initial.middle_name ||
          initial.suffix ||
          initial.phonetic_first ||
          initial.phonetic_middle ||
          initial.phonetic_last ||
          initial.nickname ||
          initial.file_as ||
          initial.department ||
          getVisibleOtherDates(initial.other_dates).length ||
          (initial.relationships && initial.relationships.length) ||
          (initial.custom_fields && initial.custom_fields.length)
      )
      setShowMore(hasExtra)
    } else {
      setDraft(emptyDraft())
      setBdayNoYear(false)
      setBdayYear("")
      setBdayMonth("")
      setBdayDay("")
      setPhotoBytes(null)
      setShowMore(false)
    }
    setNewCatName("")
  }, [open, initial])

  if (!open) return null

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const { dataUrl, bytes } = await compressContactPhoto(file)
      setDraft((d) => ({ ...d, photo_thumb: dataUrl }))
      setPhotoBytes(bytes)
      toast.success(`Photo compressed to ${(bytes / 1024).toFixed(1)} KB`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not process photo")
    }
  }

  const updateLabeled = (
    key: "phones" | "emails" | "websites" | "other_dates" | "relationships" | "custom_fields",
    idx: number,
    field: "label" | "value",
    val: string
  ) => {
    setDraft((d) => {
      const arr = [...(d[key] as LabeledValue[])]
      arr[idx] = { ...arr[idx], [field]: val }
      return { ...d, [key]: arr }
    })
  }

  const addLabeled = (
    key: "phones" | "emails" | "websites" | "other_dates" | "relationships" | "custom_fields",
    defaultLabel: string
  ) => {
    setDraft((d) => ({
      ...d,
      [key]: [...(d[key] as LabeledValue[]), { label: defaultLabel, value: "" }],
    }))
  }

  const removeLabeled = (
    key: "phones" | "emails" | "websites" | "other_dates" | "relationships" | "custom_fields",
    idx: number
  ) => {
    setDraft((d) => ({
      ...d,
      [key]: (d[key] as LabeledValue[]).filter((_, i) => i !== idx),
    }))
  }

  const updateAddress = (idx: number, field: keyof ContactAddress, val: string) => {
    setDraft((d) => {
      const arr = [...d.addresses]
      arr[idx] = { ...arr[idx], [field]: val }
      return { ...d, addresses: arr }
    })
  }

  const toggleCategory = (catId: string) => {
    setDraft((d) => ({
      ...d,
      category_ids: d.category_ids.includes(catId)
        ? d.category_ids.filter((id) => id !== catId)
        : [...d.category_ids, catId],
    }))
  }

  const handleQuickAddCategory = async () => {
    const clean = newCatName.trim()
    if (!clean || !onQuickCreateCategory) return
    const created = await onQuickCreateCategory(clean)
    if (created) {
      setDraft((d) => ({
        ...d,
        category_ids: Array.from(new Set([...d.category_ids, created.id])),
      }))
      setNewCatName("")
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!hasPersonOrBusinessName(draft)) {
      toast.error("Please enter at least a person name or a company/business name.")
      return
    }

    // Build birthday without inventing a year
    let birthday: string | null = null
    let birthday_no_year: string | null = null
    if (bdayMonth && bdayDay) {
      const dd = String(Math.min(31, Math.max(1, Number(bdayDay) || 1))).padStart(2, "0")
      if (bdayNoYear || !bdayYear.trim()) {
        birthday_no_year = `--${bdayMonth}-${dd}`
      } else {
        const y = Number(bdayYear.trim())
        if (!Number.isInteger(y) || y < 1850 || y > 2150) {
          toast.error("Please enter a valid 4-digit birthday year, or check 'No year'.")
          return
        }
        birthday = `${y}-${bdayMonth}-${dd}`
      }
    }

    setSaving(true)
    try {
      await onSave(
        {
          ...draft,
          birthday,
          birthday_no_year,
        },
        initial?.id
      )
      onClose()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save contact")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-5">
          <h2 className="text-base font-semibold sm:text-lg">
            {initial ? "Edit Contact" : "Add Contact"}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, is_favorite: !d.is_favorite }))}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                draft.is_favorite
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                  : "bg-slate-800 text-slate-400 hover:text-slate-200"
              }`}
              title="Toggle favorite"
            >
              <Star className={`h-3.5 w-3.5 ${draft.is_favorite ? "fill-amber-400 text-amber-400" : ""}`} />
              Favorite
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Type + Photo row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-1">
              {(["personal", "business"] as ContactType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, contact_type: t }))}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                    draft.contact_type === t
                      ? "bg-cyan-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t === "personal" ? <User className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              {draft.photo_thumb ? (
                <img
                  src={draft.photo_thumb}
                  alt="Contact avatar"
                  className="h-12 w-12 rounded-full border border-slate-700 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-slate-400">
                  <User className="h-5 w-5" />
                </div>
              )}
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700">
                    <Upload className="h-3.5 w-3.5" />
                    {draft.photo_thumb ? "Change photo" : "Add photo"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {draft.photo_thumb && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraft((d) => ({ ...d, photo_thumb: null }))
                        setPhotoBytes(null)
                      }}
                      className="text-xs text-rose-400 hover:text-rose-300"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {photoBytes != null && (
                  <span className="text-[11px] text-slate-400">
                    Compressed thumbnail: {(photoBytes / 1024).toFixed(1)} KB
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Core Name & Company */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">First name</label>
              <input
                type="text"
                value={draft.first_name || ""}
                onChange={(e) => setDraft((d) => ({ ...d, first_name: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                placeholder="First name"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Last name</label>
              <input
                type="text"
                value={draft.last_name || ""}
                onChange={(e) => setDraft((d) => ({ ...d, last_name: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                placeholder="Last name"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Company / Business</label>
              <input
                type="text"
                value={draft.company || ""}
                onChange={(e) => setDraft((d) => ({ ...d, company: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                placeholder="Company or business name"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Job title</label>
              <input
                type="text"
                value={draft.job_title || ""}
                onChange={(e) => setDraft((d) => ({ ...d, job_title: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                placeholder="Job title"
              />
            </div>
          </div>

          {/* Phones */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Phones
              </label>
              <button
                type="button"
                onClick={() => addLabeled("phones", "Mobile")}
                className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" /> Add phone
              </button>
            </div>
            {draft.phones.map((p, idx) => (
              <div key={idx} className="flex gap-2">
                <select
                  value={PHONE_LABELS.includes(p.label) ? p.label : "Other"}
                  onChange={(e) => updateLabeled("phones", idx, "label", e.target.value)}
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  {PHONE_LABELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <input
                  type="tel"
                  value={p.value}
                  onChange={(e) => updateLabeled("phones", idx, "value", e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  placeholder="+1 555-0100"
                />
                <button
                  type="button"
                  onClick={() => removeLabeled("phones", idx)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                  aria-label="Remove phone"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Emails */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Emails
              </label>
              <button
                type="button"
                onClick={() => addLabeled("emails", "Personal")}
                className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" /> Add email
              </button>
            </div>
            {draft.emails.map((em, idx) => (
              <div key={idx} className="flex gap-2">
                <select
                  value={EMAIL_LABELS.includes(em.label) ? em.label : "Other"}
                  onChange={(e) => updateLabeled("emails", idx, "label", e.target.value)}
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  {EMAIL_LABELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <input
                  type="email"
                  value={em.value}
                  onChange={(e) => updateLabeled("emails", idx, "value", e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  placeholder="name@example.com"
                />
                <button
                  type="button"
                  onClick={() => removeLabeled("emails", idx)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                  aria-label="Remove email"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Addresses */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Addresses
              </label>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    addresses: [
                      ...d.addresses,
                      { label: "Home", street: "", street2: "", city: "", state: "", postalCode: "", country: "" },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" /> Add address
              </button>
            </div>
            {draft.addresses.map((addr, idx) => (
              <div key={idx} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={ADDRESS_LABELS.includes(addr.label) ? addr.label : "Other"}
                    onChange={(e) => updateAddress(idx, "label", e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                  >
                    {ADDRESS_LABELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({ ...d, addresses: d.addresses.filter((_, i) => i !== idx) }))
                    }
                    className="text-xs text-rose-400 hover:text-rose-300"
                  >
                    Remove
                  </button>
                </div>
                <input
                  type="text"
                  value={addr.street}
                  onChange={(e) => updateAddress(idx, "street", e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
                  placeholder="Street address"
                />
                <input
                  type="text"
                  value={addr.street2 || ""}
                  onChange={(e) => updateAddress(idx, "street2", e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
                  placeholder="Apt / Suite (optional)"
                />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input
                    type="text"
                    value={addr.city}
                    onChange={(e) => updateAddress(idx, "city", e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                    placeholder="City"
                  />
                  <input
                    type="text"
                    value={addr.state}
                    onChange={(e) => updateAddress(idx, "state", e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                    placeholder="State"
                  />
                  <input
                    type="text"
                    value={addr.postalCode}
                    onChange={(e) => updateAddress(idx, "postalCode", e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                    placeholder="ZIP / Postal"
                  />
                  <input
                    type="text"
                    value={addr.country}
                    onChange={(e) => updateAddress(idx, "country", e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                    placeholder="Country"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Websites */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Websites
              </label>
              <button
                type="button"
                onClick={() => addLabeled("websites", "Website")}
                className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" /> Add website
              </button>
            </div>
            {draft.websites.map((w, idx) => (
              <div key={idx} className="flex gap-2">
                <select
                  value={WEBSITE_LABELS.includes(w.label) ? w.label : "Other"}
                  onChange={(e) => updateLabeled("websites", idx, "label", e.target.value)}
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-200"
                >
                  {WEBSITE_LABELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={w.value}
                  onChange={(e) => updateLabeled("websites", idx, "value", e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  placeholder="https://example.com"
                />
                <button
                  type="button"
                  onClick={() => removeLabeled("websites", idx)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Birthday (supports yearless birthdays without inventing a year) */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Birthday
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={bdayNoYear}
                  onChange={(e) => {
                    setBdayNoYear(e.target.checked)
                    if (e.target.checked) setBdayYear("")
                  }}
                  className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                />
                No year (month &amp; day only)
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={bdayMonth}
                onChange={(e) => setBdayMonth(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-white"
              >
                <option value="">Month</option>
                {MONTHS.map((m) => (
                  <option key={m.val} value={m.val}>
                    {m.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={31}
                value={bdayDay}
                onChange={(e) => setBdayDay(e.target.value)}
                placeholder="Day"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-white"
              />
              <input
                type="number"
                min={1850}
                max={2150}
                disabled={bdayNoYear}
                value={bdayNoYear ? "" : bdayYear}
                onChange={(e) => setBdayYear(e.target.value)}
                placeholder={bdayNoYear ? "No year" : "Year (opt)"}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-white disabled:opacity-40"
              />
            </div>
          </div>

          {/* Categories */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Categories / Labels
            </label>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => {
                const active = draft.category_ids.includes(cat.id)
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-cyan-600 text-white"
                        : "border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {cat.name}
                  </button>
                )
              })}
            </div>
            {onQuickCreateCategory && (
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      handleQuickAddCategory()
                    }
                  }}
                  placeholder="New category name..."
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleQuickAddCategory}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  + Add
                </button>
              </div>
            )}
          </div>

          {/* Collapsible More Details */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50">
            <button
              type="button"
              onClick={() => setShowMore((s) => !s)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-300 hover:text-white"
            >
              <span>More details (prefix, phonetic, nickname, dates, relationships, custom fields)</span>
              {showMore ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showMore && (
              <div className="space-y-4 border-t border-slate-800 p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={draft.prefix || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, prefix: e.target.value }))}
                    placeholder="Prefix (Dr., Ms.)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.middle_name || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, middle_name: e.target.value }))}
                    placeholder="Middle name"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.suffix || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, suffix: e.target.value }))}
                    placeholder="Suffix (Jr., PhD)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.phonetic_first || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, phonetic_first: e.target.value }))}
                    placeholder="Phonetic first"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.phonetic_middle || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, phonetic_middle: e.target.value }))}
                    placeholder="Phonetic middle"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.phonetic_last || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, phonetic_last: e.target.value }))}
                    placeholder="Phonetic last"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.nickname || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, nickname: e.target.value }))}
                    placeholder="Nickname"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.file_as || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, file_as: e.target.value }))}
                    placeholder="File as"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={draft.department || ""}
                    onChange={(e) => setDraft((d) => ({ ...d, department: e.target.value }))}
                    placeholder="Department"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
                  />
                </div>

                {/* Other dates */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Other dates</span>
                    <button
                      type="button"
                      onClick={() => addLabeled("other_dates", "Anniversary")}
                      className="text-xs text-cyan-400 hover:text-cyan-300"
                    >
                      + Add date
                    </button>
                  </div>
                  {draft.other_dates.map((od, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={od.label}
                        onChange={(e) => updateLabeled("other_dates", idx, "label", e.target.value)}
                        placeholder="Label"
                        className="w-32 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={od.value}
                        onChange={(e) => updateLabeled("other_dates", idx, "value", e.target.value)}
                        placeholder="YYYY-MM-DD or --MM-DD"
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => removeLabeled("other_dates", idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Relationships */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Relationships</span>
                    <button
                      type="button"
                      onClick={() => addLabeled("relationships", "Spouse")}
                      className="text-xs text-cyan-400 hover:text-cyan-300"
                    >
                      + Add relationship
                    </button>
                  </div>
                  {draft.relationships.map((rel, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={rel.label}
                        onChange={(e) => updateLabeled("relationships", idx, "label", e.target.value)}
                        placeholder="Relation (Spouse, Assistant)"
                        className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={rel.value}
                        onChange={(e) => updateLabeled("relationships", idx, "value", e.target.value)}
                        placeholder="Name"
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => removeLabeled("relationships", idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Custom fields */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Custom fields</span>
                    <button
                      type="button"
                      onClick={() => addLabeled("custom_fields", "Custom")}
                      className="text-xs text-cyan-400 hover:text-cyan-300"
                    >
                      + Add custom field
                    </button>
                  </div>
                  {draft.custom_fields.map((cf, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={cf.label}
                        onChange={(e) => updateLabeled("custom_fields", idx, "label", e.target.value)}
                        placeholder="Field name"
                        className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={cf.value}
                        onChange={(e) => updateLabeled("custom_fields", idx, "value", e.target.value)}
                        placeholder="Value"
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => removeLabeled("custom_fields", idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Notes
            </label>
            <textarea
              rows={3}
              value={draft.notes || ""}
              onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              placeholder="Multi-line notes..."
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-cyan-600 px-5 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              {saving ? "Saving..." : initial ? "Save Changes" : "Create Contact"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
