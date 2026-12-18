"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  BookOpen,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Paintbrush,
  Phone,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Upload,
  Wifi,
  Wrench,
  X,
  Zap,
} from "lucide-react"
import { toast } from "sonner"
import {
  deleteHomeAutomationItem,
  saveHomeAutomationItem,
  type HomeAutomationItem,
} from "@/lib/home-automation"
import {
  HOME_INFO_SECTION_HELP,
  MAX_HOME_INFO_NOTES_CHARS,
  buildWifiQrPayload,
  parseHomeInfoText,
  validateHomeInfoImportFile,
  validateHomeInfoPasteSize,
  type HomeInfoSection,
  type ParsedHomeInfoRecord,
} from "@/lib/home-info-parser"

export interface HomeInfoRecordData {
  section: HomeInfoSection
  fields: Record<string, string>
  /** Secret stored encoded separately from notes/raw text; masked by default, reveals 60s. */
  secretRef?: string
}

const BANNER_DISMISSED_KEY = "slh_home_info_egress_banner_v1"

const SECTIONS: Array<{
  id: HomeInfoSection
  label: string
  Icon: React.ComponentType<{ className?: string }>
  fieldDefs: Array<{ key: string; label: string; type?: "text" | "date" | "url" | "color" | "textarea" }>
}> = [
  {
    id: "appliances",
    label: "Appliances",
    Icon: Wrench,
    fieldDefs: [
      { key: "name", label: "Name" },
      { key: "brand", label: "Brand" },
      { key: "model", label: "Model" },
      { key: "serial", label: "Serial" },
      { key: "purchaseDate", label: "Purchase Date", type: "date" },
      { key: "store", label: "Store" },
      { key: "price", label: "Price ($)" },
      { key: "warrantyEnd", label: "Warranty End", type: "date" },
      { key: "room", label: "Room" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    id: "wifi",
    label: "Wi-Fi",
    Icon: Wifi,
    fieldDefs: [
      { key: "ssid", label: "Network Name (SSID)" },
      { key: "security", label: "Security" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    id: "breaker",
    label: "Breaker Panel",
    Icon: Zap,
    fieldDefs: [
      { key: "number", label: "Breaker #" },
      { key: "amps", label: "Amps" },
      { key: "description", label: "Description" },
      { key: "room", label: "Room" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    id: "paint",
    label: "Paint & Finishes",
    Icon: Paintbrush,
    fieldDefs: [
      { key: "room", label: "Room" },
      { key: "brand", label: "Brand" },
      { key: "colorName", label: "Color Name" },
      { key: "colorCode", label: "Color Code" },
      { key: "swatch", label: "Swatch", type: "color" },
      { key: "finish", label: "Finish" },
      { key: "date", label: "Date", type: "date" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    id: "contacts",
    label: "Who to Call",
    Icon: Phone,
    fieldDefs: [
      { key: "name", label: "Name / Company" },
      { key: "trade", label: "Trade" },
      { key: "phone", label: "Phone" },
      { key: "email", label: "Email" },
      { key: "accountNumber", label: "Account #" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    id: "manuals",
    label: "Manuals & Links",
    Icon: BookOpen,
    fieldDefs: [
      { key: "title", label: "Title" },
      { key: "type", label: "Type" },
      { key: "url", label: "Web Link", type: "url" },
      { key: "notes", label: "Short Text Notes", type: "textarea" },
    ],
  },
]

function encodeSecret(raw: string): string {
  if (!raw) return ""
  try {
    return typeof btoa === "function" ? btoa(unescape(encodeURIComponent(raw))) : raw
  } catch {
    return raw
  }
}

function decodeSecret(enc?: string): string {
  if (!enc) return ""
  try {
    return typeof atob === "function" ? decodeURIComponent(escape(atob(enc))) : enc
  } catch {
    return ""
  }
}

export function HomeInfoTab({
  userId,
  items,
  onItemsChange,
}: {
  userId?: string
  items: HomeAutomationItem[]
  onItemsChange: (next: HomeAutomationItem[]) => void
}) {
  const [section, setSection] = useState<HomeInfoSection>("appliances")
  const [search, setSearch] = useState("")
  const [bannerHidden, setBannerHidden] = useState(false)
  const [helpSection, setHelpSection] = useState<HomeInfoSection | null>(null)

  // Manual Add modal
  const [addOpen, setAddOpen] = useState(false)
  const [manualFields, setManualFields] = useState<Record<string, string>>({})
  const [manualSecret, setManualSecret] = useState("")

  // Smart Paste modal
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState("")
  const [pasteError, setPasteError] = useState<string | null>(null)
  const [previewRecords, setPreviewRecords] = useState<ParsedHomeInfoRecord[] | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Secret Reveal (60s auto-mask) + QR modal
  const [revealedIds, setRevealedIds] = useState<Record<string, number>>({})
  const [qrItem, setQrItem] = useState<{ ssid: string; payload: string } | null>(null)

  useEffect(() => {
    try {
      setBannerHidden(localStorage.getItem(BANNER_DISMISSED_KEY) === "1")
    } catch {}
  }, [])

  // Auto re-mask revealed secrets after 60s
  useEffect(() => {
    const keys = Object.keys(revealedIds)
    if (keys.length === 0) return
    const timer = setInterval(() => {
      const now = Date.now()
      setRevealedIds((prev) => {
        const next: Record<string, number> = {}
        for (const [k, exp] of Object.entries(prev)) {
          if (exp > now) next[k] = exp
        }
        return Object.keys(next).length === Object.keys(prev).length ? prev : next
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [revealedIds])

  const infoItems = useMemo(
    () =>
      items.filter((i) => (i.kind as string) === "info") as unknown as HomeAutomationItem<HomeInfoRecordData>[],
    [items]
  )

  const approxKb = useMemo(() => {
    const bytes = new TextEncoder().encode(JSON.stringify(infoItems)).length
    return Math.max(0.1, bytes / 1024).toFixed(1)
  }, [infoItems])

  const currentMeta = SECTIONS.find((s) => s.id === section)!
  const currentList = useMemo(() => {
    const q = search.trim().toLowerCase()
    return infoItems
      .filter((i) => i.data?.section === section)
      .filter((i) => {
        if (!q) return true
        return JSON.stringify(i.data?.fields || {}).toLowerCase().includes(q)
      })
  }, [infoItems, section, search])

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault()
    const noteLen = (manualFields.notes || "").length
    if (noteLen > MAX_HOME_INFO_NOTES_CHARS) {
      toast.error(`Notes exceed ${MAX_HOME_INFO_NOTES_CHARS.toLocaleString()} characters.`)
      return
    }
    const item: HomeAutomationItem<HomeInfoRecordData> = {
      id: crypto.randomUUID(),
      kind: "info" as any,
      data: {
        section,
        fields: { ...manualFields },
        secretRef: section === "wifi" && manualSecret ? encodeSecret(manualSecret) : undefined,
      },
    }
    const saved = await saveHomeAutomationItem(item as unknown as HomeAutomationItem, userId)
    onItemsChange([...items, saved])
    setAddOpen(false)
    setManualFields({})
    setManualSecret("")
    toast.success("Saved")
  }

  const handleParsePaste = () => {
    setPasteError(null)
    const size = validateHomeInfoPasteSize(pasteText)
    if (!size.ok) {
      setPasteError(size.error || "Paste is too large.")
      return
    }
    const res = parseHomeInfoText(section, pasteText)
    if (res.error) {
      setPasteError(res.error)
      return
    }
    setPreviewRecords(res.records)
  }

  const handleLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const check = validateHomeInfoImportFile(file.name, file.size)
    if (!check.ok) {
      toast.error(check.error || "Unsupported file")
      return
    }
    const text = await file.text()
    setPasteText(text)
    setPasteError(null)
    setPasteOpen(true)
    const res = parseHomeInfoText(section, text)
    if (res.error) setPasteError(res.error)
    else setPreviewRecords(res.records)
  }

  const handleConfirmPreview = async () => {
    if (!previewRecords || previewRecords.length === 0) return
    const next = [...items]
    for (const rec of previewRecords) {
      const item: HomeAutomationItem<HomeInfoRecordData> = {
        id: crypto.randomUUID(),
        kind: "info" as any,
        data: {
          section: rec.section,
          fields: { ...rec.fields },
          secretRef: rec.secretPassword ? encodeSecret(rec.secretPassword) : undefined,
        },
      }
      const saved = await saveHomeAutomationItem(item as unknown as HomeAutomationItem, userId)
      next.push(saved)
    }
    onItemsChange(next)
    // Clear raw pasted text immediately so secrets never linger
    setPasteText("")
    setPreviewRecords(null)
    setPasteOpen(false)
    toast.success(`Saved ${previewRecords.length} item${previewRecords.length === 1 ? "" : "s"}`)
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this Home Info item?")) return
    await deleteHomeAutomationItem(id, userId)
    onItemsChange(items.filter((x) => x.id !== id))
    toast.success("Deleted")
  }

  const handlePrintBinder = () => {
    const win = window.open("", "_blank")
    if (!win) {
      toast.error("Pop-up blocked.")
      return
    }
    const html = SECTIONS.map((sec) => {
      const rows = infoItems.filter((i) => i.data?.section === sec.id)
      if (rows.length === 0) return ""
      const list = rows
        .map((r) => {
          const pairs = Object.entries(r.data.fields || {})
            .filter(([, v]) => v)
            .map(([k, v]) => `<strong>${k}:</strong> ${String(v).replace(/</g, "&lt;")}`)
            .join(" &middot; ")
          const secretNote = r.data.secretRef ? " &middot; <em>(Secret omitted from print)</em>" : ""
          return `<li style="margin:6px 0;">${pairs}${secretNote}</li>`
        })
        .join("")
      return `<h2>${sec.label}</h2><ul>${list}</ul>`
    }).join("")
    win.document.write(`<!doctype html><html><head><title>Home Info Binder</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;max-width:800px;margin:0 auto;}h2{border-bottom:1px solid #ddd;padding-bottom:4px;margin-top:20px;}</style>
      </head><body><h1>Home Info Binder</h1><p style="font-size:12px;color:#555;">Secrets (Wi-Fi passwords) are excluded by default.</p>${html || "<p>No items yet.</p>"}<script>window.print()</script></body></html>`)
    win.document.close()
  }

  const noteChars = (manualFields.notes || "").length

  return (
    <div className="space-y-3 text-xs">
      {/* Dismissible Egress Banner */}
      {!bannerHidden && (
        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-400/30 text-blue-100 flex items-start justify-between gap-2">
          <div className="leading-relaxed">
            <strong>Text only keeps Supabase egress very low.</strong> Each item is a few KB. Avoid pasting whole manuals: save the manufacturer&apos;s web link instead. Long pasted text is loaded only when you open that item.
          </div>
          <button
            type="button"
            onClick={() => {
              setBannerHidden(true)
              try {
                localStorage.setItem(BANNER_DISMISSED_KEY, "1")
              } catch {}
            }}
            aria-label="Dismiss egress tip"
            className="p-1 rounded hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sub-section chips + Print Binder */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {SECTIONS.map((s) => {
            const count = infoItems.filter((i) => i.data?.section === s.id).length
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                aria-label={`${s.label} (${count})`}
                className={`min-h-[36px] px-3 rounded-full border font-bold shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  section === s.id
                    ? "bg-blue-600 border-blue-500 text-white"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                <s.Icon className="h-3.5 w-3.5" />
                <span>{s.label}</span>
                <span className="opacity-70">{count}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={handlePrintBinder}
          title="Print home binder (excludes secrets)"
          aria-label="Print home binder"
          className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print binder</span>
        </button>
      </div>

      {/* Section Toolbar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-black text-white flex items-center gap-1.5">
            <currentMeta.Icon className="h-4 w-4 text-amber-300" />
            <span>{currentMeta.label}</span>
          </h2>
          <button
            type="button"
            onClick={() => setHelpSection(section)}
            title={`How to use ${currentMeta.label}`}
            aria-label={`Help for ${currentMeta.label}`}
            className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${currentMeta.label.toLowerCase()}...`}
              aria-label={`Search ${currentMeta.label}`}
              className="h-9 w-40 sm:w-48 pl-8 pr-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setPasteError(null)
              setPreviewRecords(null)
              setPasteOpen(true)
            }}
            title="Paste details copied from an email, receipt or manual and the app will place them in the right fields. You review before saving."
            aria-label="Paste text"
            className="h-9 px-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-400/40 text-indigo-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>Paste text</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Reads a text file on this device. Nothing is uploaded."
            aria-label="Import .txt or .csv file"
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import .txt/.csv</span>
          </button>
          <input ref={fileInputRef} type="file" onChange={handleLocalFile} className="hidden" />
          <button
            type="button"
            onClick={() => {
              setManualFields(section === "paint" ? { swatch: "#e5e7eb" } : {})
              setManualSecret("")
              setAddOpen(true)
            }}
            aria-label={`Add ${currentMeta.label} item`}
            title={`Add ${currentMeta.label} item`}
            className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
      </div>

      {/* Items List */}
      {currentList.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-2">
          <FileText className="h-7 w-7 text-slate-500 mx-auto" />
          <p className="text-slate-300 font-bold">No {currentMeta.label.toLowerCase()} yet. Tap + Add or try Paste text.</p>
          <p className="text-[11px] text-slate-500 font-mono whitespace-pre-wrap">{HOME_INFO_SECTION_HELP[section].example}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {currentList.map((item) => {
            const f = item.data.fields || {}
            const isRevealed = Boolean(revealedIds[item.id] && revealedIds[item.id] > Date.now())
            const decoded = item.data.secretRef ? decodeSecret(item.data.secretRef) : ""
            return (
              <div key={item.id} className="p-3.5 rounded-2xl bg-slate-900 border border-white/10 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    {section === "paint" && f.swatch && (
                      <span
                        className="h-6 w-6 rounded-lg border border-white/25 shrink-0"
                        style={{ backgroundColor: f.swatch }}
                        title={f.swatch}
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-white truncate">
                        {f.name || f.ssid || f.title || f.colorName || (f.number ? `Breaker #${f.number}` : "Item")}
                      </h3>
                      {(f.room || f.trade || f.brand || f.amps) && (
                        <div className="text-[11px] text-slate-400 truncate">
                          {[f.brand, f.room, f.trade, f.amps ? `${f.amps}A` : ""].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label="Delete item"
                    title="Delete item"
                    className="h-8 w-8 rounded-lg bg-rose-950/50 hover:bg-rose-500/25 text-rose-300 inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300">
                  {Object.entries(f)
                    .filter(([k, v]) => v && k !== "notes" && k !== "swatch" && k !== "url")
                    .map(([k, v]) => (
                      <div key={k} className="truncate">
                        <span className="text-slate-500 capitalize">{k}: </span>
                        <span>{v}</span>
                        {(k === "model" || k === "serial") && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(v)
                              toast.success(`Copied ${k}`)
                            }}
                            aria-label={`Copy ${k}`}
                            title={`Copy ${k}`}
                            className="ml-1 text-slate-400 hover:text-white inline-flex cursor-pointer"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                </div>

                {f.url && (
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 underline text-[11px]"
                  >
                    Open manual link
                  </a>
                )}

                {item.data.secretRef && (
                  <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-amber-200 truncate">
                      {isRevealed ? decoded : "••••••••••••"}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isRevealed) {
                            setRevealedIds((prev) => {
                              const next = { ...prev }
                              delete next[item.id]
                              return next
                            })
                          } else {
                            setRevealedIds((prev) => ({ ...prev, [item.id]: Date.now() + 60_000 }))
                            toast.info("Secret shown for 60 seconds")
                          }
                        }}
                        title="Shows the secret for 60 seconds after unlock."
                        aria-label={isRevealed ? "Hide secret" : "Reveal secret"}
                        className="h-7 px-2 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isRevealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        <span>{isRevealed ? "Hide" : "Reveal"}</span>
                      </button>
                      {section === "wifi" && (
                        <button
                          type="button"
                          onClick={() =>
                            setQrItem({
                              ssid: f.ssid || "Wi-Fi",
                              payload: buildWifiQrPayload(f.ssid || "", decoded, f.security || "WPA2"),
                            })
                          }
                          title="Show on-device Wi-Fi QR payload"
                          aria-label="Show QR"
                          className="h-7 px-2 rounded-lg bg-slate-800 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <QrCode className="h-3 w-3" /> QR
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {f.notes && <p className="text-[11px] text-slate-400 whitespace-pre-wrap break-words">{f.notes}</p>}
              </div>
            )
          })}
        </div>
      )}

      {/* Egress Size Footer */}
      <div className="pt-2 text-right text-[11px] text-slate-500">
        Home Info size: about {approxKb} KB
      </div>

      {/* SMART PASTE MODAL */}
      {pasteOpen && (
        <div className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">Smart Paste — {currentMeta.label}</h3>
              <button type="button" onClick={() => setPasteOpen(false)} className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            {!previewRecords ? (
              <>
                <p className="text-slate-400">
                  Paste text copied from an email, receipt or manual (max 20 KB). Parsed locally on this device — zero AI or network calls.
                </p>
                <textarea
                  rows={8}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={HOME_INFO_SECTION_HELP[section].example}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                />
                {pasteError && <p className="text-rose-300 font-bold">{pasteError}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setPasteOpen(false)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">Cancel</button>
                  <button type="button" onClick={handleParsePaste} className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-black cursor-pointer">Preview Parsed Fields</button>
                </div>
              </>
            ) : (
              <>
                <p className="text-slate-400">Review every detected field before saving. Nothing saves until you click <strong>Confirm &amp; Save</strong>.</p>
                <div className="space-y-3">
                  {previewRecords.map((rec, idx) => (
                    <div key={rec.id} className="p-3 rounded-xl bg-slate-900 border border-slate-700 space-y-2">
                      <div className="font-bold text-amber-300">Record {idx + 1}</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Object.entries(rec.fields).map(([k, v]) => {
                          const low = rec.lowConfidenceFields.includes(k)
                          return (
                            <div key={k}>
                              <label className="block text-[10px] font-bold text-slate-400 capitalize">
                                {k}{low ? " (low confidence)" : ""}
                              </label>
                              <input
                                value={v}
                                onChange={(e) =>
                                  setPreviewRecords((prev) =>
                                    prev
                                      ? prev.map((r, ri) =>
                                          ri === idx ? { ...r, fields: { ...r.fields, [k]: e.target.value } } : r
                                        )
                                      : null
                                  )
                                }
                                className={`w-full h-8 px-2 rounded-lg bg-slate-950 border text-white ${
                                  low ? "border-amber-400" : "border-slate-700"
                                }`}
                              />
                              {rec.sourceLines[k] && (
                                <div className="text-[10px] text-slate-500 truncate">From: {rec.sourceLines[k]}</div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                      {rec.secretPassword && (
                        <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-2 py-1">
                          Wi-Fi password detected — will be stored separately in the masked secret path (never in notes or raw text).
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-800">
                  <button type="button" onClick={() => setPreviewRecords(null)} className="h-9 px-3 rounded-xl bg-slate-800 font-bold cursor-pointer">Back</button>
                  <button type="button" onClick={handleConfirmPreview} className="h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-black cursor-pointer">Confirm &amp; Save</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MANUAL ADD MODAL */}
      {addOpen && (
        <div className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSaveManual} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">Add {currentMeta.label}</h3>
              <button type="button" onClick={() => setAddOpen(false)} className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            {currentMeta.fieldDefs.map((fd) => (
              <div key={fd.key}>
                <label className="block font-bold text-slate-400 mb-1">
                  {fd.label}
                  {fd.key === "notes" && (
                    <span className={`ml-2 font-normal ${noteChars >= MAX_HOME_INFO_NOTES_CHARS * 0.8 ? "text-amber-300" : "text-slate-500"}`}>
                      {noteChars.toLocaleString()} / {MAX_HOME_INFO_NOTES_CHARS.toLocaleString()}
                    </span>
                  )}
                </label>
                {fd.type === "textarea" ? (
                  <textarea
                    rows={3}
                    maxLength={MAX_HOME_INFO_NOTES_CHARS}
                    value={manualFields[fd.key] || ""}
                    onChange={(e) => setManualFields({ ...manualFields, [fd.key]: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                ) : fd.type === "color" ? (
                  <input
                    type="color"
                    value={manualFields[fd.key] || "#e5e7eb"}
                    onChange={(e) => setManualFields({ ...manualFields, [fd.key]: e.target.value })}
                    className="h-10 w-20 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer"
                  />
                ) : (
                  <input
                    type={fd.type || "text"}
                    value={manualFields[fd.key] || ""}
                    onChange={(e) => setManualFields({ ...manualFields, [fd.key]: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                )}
              </div>
            ))}
            {section === "wifi" && (
              <div>
                <label className="block font-bold text-slate-400 mb-1">Password (masked by default)</label>
                <input
                  type="password"
                  value={manualSecret}
                  onChange={(e) => setManualSecret(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setAddOpen(false)} className="h-9 px-4 rounded-xl bg-slate-800 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="h-9 px-5 rounded-xl bg-blue-600 font-black cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* PER-SECTION "?" HELP SHEET */}
      {helpSection && (
        <div className="fixed inset-0 z-[135] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setHelpSection(null)}>
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-2.5 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black">How to use {HOME_INFO_SECTION_HELP[helpSection].title}</h3>
              <button type="button" onClick={() => setHelpSection(null)} className="h-8 w-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-slate-300"><strong>What it is for:</strong> {HOME_INFO_SECTION_HELP[helpSection].purpose}</p>
            <p className="text-slate-300"><strong>Add manually:</strong> {HOME_INFO_SECTION_HELP[helpSection].manual}</p>
            <div>
              <div className="font-bold text-slate-300 mb-1">Paste text example:</div>
              <pre className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-amber-200 whitespace-pre-wrap">{HOME_INFO_SECTION_HELP[helpSection].example}</pre>
            </div>
            <p className="text-slate-300"><strong>Secrets:</strong> {HOME_INFO_SECTION_HELP[helpSection].secretRule}</p>
            <p className="text-blue-200"><strong>Egress tip:</strong> {HOME_INFO_SECTION_HELP[helpSection].egressTip}</p>
          </div>
        </div>
      )}

      {/* ON-DEVICE WI-FI QR PAYLOAD MODAL */}
      {qrItem && (
        <div className="fixed inset-0 z-[135] bg-black/80 flex items-center justify-center p-4" onClick={() => setQrItem(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-[#0d111a] border border-slate-700 p-5 space-y-3 text-white" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-black">Wi-Fi Share Payload — {qrItem.ssid}</h3>
            <p className="text-[11px] text-slate-400">Built on this device with zero network calls.</p>
            <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] break-all whitespace-pre-wrap text-emerald-300">
              {qrItem.payload}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(qrItem.payload)
                  toast.success("Copied Wi-Fi QR payload")
                }}
                className="h-9 px-3 rounded-xl bg-blue-600 font-bold cursor-pointer"
              >
                Copy payload
              </button>
              <button type="button" onClick={() => setQrItem(null)} className="h-9 px-3 rounded-xl bg-slate-800 font-bold cursor-pointer">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
