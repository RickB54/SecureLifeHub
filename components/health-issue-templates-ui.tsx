"use client"

import React, { useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileUp,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import {
  ISSUE_STARTER_TEMPLATES,
  type IssueStarterTemplate,
} from "@/lib/health-issues-api"
import {
  CUSTOM_FIELD_TYPE_OPTIONS,
  DETAIL_SECTION_DEFS,
  LIST_METADATA,
  deleteUserIssueTemplate,
  loadEditableLists,
  loadHiddenBuiltinTemplateKeys,
  saveEditableLists,
  saveHiddenBuiltinTemplateKeys,
  saveUserIssueTemplate,
  type CustomFieldType,
  type EditableListKey,
  type IssueCustomField,
  type IssueEditableLists,
  type UserIssueTemplate,
} from "@/lib/health-issue-customization"
import { joinWriteupSections, splitWriteupSections, type WriteupSection } from "@/lib/health-markdown"

// ==============================================================================
// CUSTOM FIELDS EDITOR ("+ Add field")
// ==============================================================================

export function CustomFieldsEditor({
  fields,
  onChange,
  showPdfCheckboxes = false,
}: {
  fields: IssueCustomField[]
  onChange: (next: IssueCustomField[]) => void
  showPdfCheckboxes?: boolean
}) {
  const [newLabel, setNewLabel] = useState("")
  const [newType, setNewType] = useState<CustomFieldType>("short_text")
  const [newOptions, setNewOptions] = useState("")
  const [adding, setAdding] = useState(false)

  const handleAdd = () => {
    if (!newLabel.trim()) {
      toast.error("Enter a field label")
      return
    }
    const field: IssueCustomField = {
      id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: newLabel.trim(),
      type: newType,
      value: newType === "checkbox" ? false : "",
      options:
        newType === "dropdown"
          ? newOptions
              .split(",")
              .map((o) => o.trim())
              .filter(Boolean)
          : undefined,
      includeInPdf: true,
    }
    onChange([...fields, field])
    setNewLabel("")
    setNewOptions("")
    setNewType("short_text")
    setAdding(false)
  }

  const updateField = (id: string, patch: Partial<IssueCustomField>) => {
    onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)))
  }

  const removeField = (id: string) => {
    onChange(fields.filter((f) => f.id !== id))
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-300">Custom fields ({fields.length})</span>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="h-7 px-2.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-[11px] font-bold text-blue-200 inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Add field
        </button>
      </div>

      {adding && (
        <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-700 space-y-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Field label (e.g. Trigger food)"
              className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as CustomFieldType)}
              className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              {CUSTOM_FIELD_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          {newType === "dropdown" && (
            <input
              type="text"
              value={newOptions}
              onChange={(e) => setNewOptions(e.target.value)}
              placeholder="Dropdown options, comma-separated (e.g. Mild, Moderate, Severe)"
              className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          )}
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setAdding(false)} className="h-7 px-2.5 rounded-lg bg-slate-800 text-slate-300 font-bold cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={handleAdd} className="h-7 px-3 rounded-lg bg-blue-600 text-white font-bold cursor-pointer">
              Add
            </button>
          </div>
        </div>
      )}

      {fields.map((f) => (
        <div key={f.id} className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-200">{f.label}</span>
            <div className="flex items-center gap-2">
              {showPdfCheckboxes && (
                <label className="inline-flex items-center gap-1 text-[10px] text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={f.includeInPdf !== false}
                    onChange={(e) => updateField(f.id, { includeInPdf: e.target.checked })}
                    className="accent-blue-500"
                  />
                  PDF
                </label>
              )}
              <button
                type="button"
                onClick={() => removeField(f.id)}
                className="text-rose-400 hover:text-rose-300 cursor-pointer"
                aria-label={`Remove ${f.label}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {f.type === "long_text" ? (
            <textarea
              rows={2}
              value={String(f.value || "")}
              onChange={(e) => updateField(f.id, { value: e.target.value })}
              className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          ) : f.type === "checkbox" ? (
            <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(f.value)}
                onChange={(e) => updateField(f.id, { value: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>{f.value ? "Yes" : "No"}</span>
            </label>
          ) : f.type === "dropdown" ? (
            <select
              value={String(f.value || "")}
              onChange={(e) => updateField(f.id, { value: e.target.value })}
              className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              <option value="">Select...</option>
              {(f.options || []).map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          ) : (
            <input
              type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "link" ? "url" : "text"}
              value={String(f.value || "")}
              onChange={(e) => updateField(f.id, { value: f.type === "number" ? e.target.value : e.target.value })}
              placeholder={f.type === "link" ? "https://..." : ""}
              className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          )}
        </div>
      ))}
    </div>
  )
}

// ==============================================================================
// IMPORT WRITE-UP MODAL (paste text/markdown -> split by headings -> reorder/rename)
// ==============================================================================

export function ImportWriteupModal({
  onClose,
  onImport,
}: {
  onClose: () => void
  onImport: (markdown: string) => void
}) {
  const [raw, setRaw] = useState("")
  const [sections, setSections] = useState<WriteupSection[] | null>(null)

  const handlePreview = () => {
    const parsed = splitWriteupSections(raw)
    if (parsed.length === 0) {
      toast.error("Paste some text first")
      return
    }
    setSections(parsed)
  }

  const move = (idx: number, dir: -1 | 1) => {
    if (!sections) return
    const target = idx + dir
    if (target < 0 || target >= sections.length) return
    const next = [...sections]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    setSections(next)
  }

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl p-5 space-y-3 text-white text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <h3 className="text-sm font-black flex items-center gap-2">
            <FileUp className="h-4 w-4 text-sky-400" /> Import Write-Up
          </h3>
          <button type="button" onClick={onClose} className="h-7 w-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!sections ? (
          <>
            <p className="text-slate-400">Paste plain text or markdown with headings (#, ##, ###). We&apos;ll split it into collapsible sections you can rename or reorder before saving.</p>
            <textarea
              rows={10}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder={"## History\nStarted in spring...\n\n## Symptoms\n- Burning\n- Redness"}
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-sky-500"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="h-8 px-3 rounded-lg bg-slate-800 text-slate-200 font-bold cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={handlePreview} className="h-8 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer">
                Split &amp; Preview
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              {sections.map((sec, idx) => (
                <div key={sec.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={sec.heading}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev ? prev.map((s, i) => (i === idx ? { ...s, heading: e.target.value } : s)) : null
                        )
                      }
                      className="flex-1 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white font-bold"
                    />
                    <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} className="h-7 w-7 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => move(idx, 1)} disabled={idx === sections.length - 1} className="h-7 w-7 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-3 whitespace-pre-wrap">{sec.body}</p>
                </div>
              ))}
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setSections(null)} className="h-8 px-3 rounded-lg bg-slate-800 text-slate-200 font-bold cursor-pointer">
                Back to paste
              </button>
              <button
                type="button"
                onClick={() => {
                  onImport(joinWriteupSections(sections))
                  onClose()
                }}
                className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer"
              >
                Use {sections.length} section{sections.length === 1 ? "" : "s"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ==============================================================================
// MANAGE LISTS MODAL
// ==============================================================================

export function ManageListsModal({
  userId,
  onClose,
  onSaved,
}: {
  userId?: string
  onClose: () => void
  onSaved?: (lists: IssueEditableLists) => void
}) {
  const [lists, setLists] = useState<IssueEditableLists>(() => loadEditableLists(userId))
  const [activeKey, setActiveKey] = useState<EditableListKey>("issueTypes")
  const [newValue, setNewValue] = useState("")

  const items = lists[activeKey] || []

  const updateKey = (nextItems: Array<{ value: string; hidden?: boolean }>) => {
    const next = { ...lists, [activeKey]: nextItems }
    setLists(next)
    saveEditableLists(next, userId)
    onSaved?.(next)
  }

  const addItem = () => {
    const v = newValue.trim()
    if (!v) return
    if (items.some((i) => i.value.toLowerCase() === v.toLowerCase())) {
      toast.error("Already in this list")
      return
    }
    updateKey([...items, { value: v, hidden: false }])
    setNewValue("")
  }

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= items.length) return
    const next = [...items]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    updateKey(next)
  }

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl p-5 text-white text-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 shrink-0">
          <h3 className="text-sm font-black flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-emerald-400" /> Manage Lists
          </h3>
          <button type="button" onClick={onClose} className="h-7 w-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto py-2.5 shrink-0">
          {LIST_METADATA.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setActiveKey(m.key)}
              className={`px-3 py-1.5 rounded-full font-bold shrink-0 border cursor-pointer ${
                activeKey === m.key
                  ? "bg-blue-600 border-blue-500 text-white"
                  : "bg-slate-900 border-slate-700 text-slate-300"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2 mb-2.5 shrink-0">
          <input
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addItem()
              }
            }}
            placeholder={`Add new ${LIST_METADATA.find((m) => m.key === activeKey)?.label.toLowerCase()} option...`}
            className="flex-1 h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
          />
          <button type="button" onClick={addItem} className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">
            + Add
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {items.map((item, idx) => (
            <div key={`${item.value}-${idx}`} className="flex items-center gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800">
              <input
                type="text"
                value={item.value}
                onChange={(e) => updateKey(items.map((it, i) => (i === idx ? { ...it, value: e.target.value } : it)))}
                className={`flex-1 h-7 px-2 rounded bg-slate-950 border border-slate-700 text-white ${item.hidden ? "opacity-50 line-through" : ""}`}
              />
              <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} className="h-7 w-7 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer" title="Move up">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => move(idx, 1)} disabled={idx === items.length - 1} className="h-7 w-7 rounded bg-slate-800 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer" title="Move down">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updateKey(items.map((it, i) => (i === idx ? { ...it, hidden: !it.hidden } : it)))}
                className="h-7 w-7 rounded bg-slate-800 text-slate-300 inline-flex items-center justify-center cursor-pointer"
                title={item.hidden ? "Show option" : "Hide option"}
              >
                {item.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-3 border-t border-slate-800 shrink-0">
          <button type="button" onClick={onClose} className="h-8 px-4 rounded-lg bg-blue-600 text-white font-black cursor-pointer">
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

// ==============================================================================
// TEMPLATE MANAGER MODAL
// ==============================================================================

export function TemplateManagerModal({
  userId,
  userTemplates,
  onTemplatesChange,
  onClose,
}: {
  userId?: string
  userTemplates: UserIssueTemplate[]
  onTemplatesChange: (next: UserIssueTemplate[]) => void
  onClose: () => void
}) {
  const [hiddenBuiltins, setHiddenBuiltins] = useState<string[]>(() => loadHiddenBuiltinTemplateKeys(userId))
  const [editing, setEditing] = useState<UserIssueTemplate | null>(null)

  const toggleBuiltin = (key: string) => {
    const next = hiddenBuiltins.includes(key)
      ? hiddenBuiltins.filter((k) => k !== key)
      : [...hiddenBuiltins, key]
    setHiddenBuiltins(next)
    saveHiddenBuiltinTemplateKeys(next, userId)
  }

  const startNew = () => {
    setEditing({
      id: "",
      name: "",
      issue_type: "Condition",
      status: "Under investigation",
      started_text: "",
      body_areas: [],
      default_symptoms: [],
      default_questions: [],
      default_treatments: [],
      default_tests: [],
      custom_fields: [],
      visible_sections: DETAIL_SECTION_DEFS.map((s) => s.id),
      summary_skeleton: "Started {since}. Areas: {areas}. Doctor: {doctor}.",
      color: "blue",
      icon: "activity",
      sort_order: userTemplates.length,
    })
  }

  const handleSaveEditing = async () => {
    if (!editing || !editing.name.trim()) {
      toast.error("Template name is required")
      return
    }
    const saved = await saveUserIssueTemplate(editing, userId)
    const exists = userTemplates.some((t) => t.id === saved.id)
    onTemplatesChange(exists ? userTemplates.map((t) => (t.id === saved.id ? saved : t)) : [...userTemplates, saved])
    setEditing(null)
    toast.success("Template saved")
  }

  const handleDuplicate = async (tpl: UserIssueTemplate) => {
    const copy = await saveUserIssueTemplate(
      { ...tpl, id: undefined, name: `${tpl.name} (Copy)`, sort_order: userTemplates.length },
      userId
    )
    onTemplatesChange([...userTemplates, copy])
    toast.success("Template duplicated")
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this custom template?")) return
    await deleteUserIssueTemplate(id, userId)
    onTemplatesChange(userTemplates.filter((t) => t.id !== id))
    toast.success("Template deleted")
  }

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(userTemplates, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "slh-health-issue-templates.json"
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      if (!Array.isArray(parsed)) throw new Error("Expected a JSON array of templates")
      const next = [...userTemplates]
      for (const raw of parsed) {
        if (!raw || typeof raw.name !== "string") continue
        const saved = await saveUserIssueTemplate({ ...raw, id: undefined }, userId)
        next.push(saved)
      }
      onTemplatesChange(next)
      toast.success("Templates imported")
    } catch (err: any) {
      toast.error(err?.message || "Invalid JSON file")
    }
    e.target.value = ""
  }

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0d111a] border border-slate-700 shadow-2xl p-5 text-white text-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 shrink-0">
          <h3 className="text-sm font-black">Template Manager</h3>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={handleExport} className="h-7 px-2.5 rounded-lg bg-slate-800 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer">
              <Download className="h-3 w-3" /> Export
            </button>
            <label className="h-7 px-2.5 rounded-lg bg-slate-800 text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer">
              <Upload className="h-3 w-3" /> Import
              <input type="file" accept="application/json" onChange={handleImport} className="hidden" />
            </label>
            <button type="button" onClick={onClose} className="h-7 w-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 py-3 pr-1">
          {editing ? (
            <div className="space-y-3">
              <div>
                <label className="block font-bold text-slate-400 mb-1">Template Name *</label>
                <input
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="w-full h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-400 mb-1">Issue Type</label>
                  <input type="text" value={editing.issue_type} onChange={(e) => setEditing({ ...editing, issue_type: e.target.value })} className="w-full h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 mb-1">Default Status</label>
                  <input type="text" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="w-full h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-400 mb-1">Summary Skeleton (supports {"{since}"}, {"{doctor}"}, {"{areas}"})</label>
                <textarea
                  rows={2}
                  value={editing.summary_skeleton || ""}
                  onChange={(e) => setEditing({ ...editing, summary_skeleton: e.target.value })}
                  className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <CustomFieldsEditor
                fields={editing.custom_fields || []}
                onChange={(cf) => setEditing({ ...editing, custom_fields: cf })}
              />
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => setEditing(null)} className="h-8 px-3 rounded-lg bg-slate-800 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="button" onClick={handleSaveEditing} className="h-8 px-4 rounded-lg bg-blue-600 font-black cursor-pointer">
                  Save Template
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-300 uppercase text-[10px]">My Custom Templates ({userTemplates.length})</span>
                  <button type="button" onClick={startNew} className="h-7 px-2.5 rounded-lg bg-blue-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
                    <Plus className="h-3 w-3" /> New template
                  </button>
                </div>
                {userTemplates.length === 0 ? (
                  <p className="text-slate-500 italic">No custom templates yet. Create one or click &quot;Save as template&quot; on any issue.</p>
                ) : (
                  userTemplates.map((tpl) => (
                    <div key={tpl.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{tpl.name}</div>
                        <div className="text-[10px] text-slate-400">{tpl.issue_type} · {tpl.status}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => setEditing(tpl)} className="h-7 w-7 rounded bg-slate-800 text-blue-300 inline-flex items-center justify-center cursor-pointer" title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDuplicate(tpl)} className="h-7 w-7 rounded bg-slate-800 text-slate-300 inline-flex items-center justify-center cursor-pointer" title="Duplicate">
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(tpl.id)} className="h-7 w-7 rounded bg-rose-950/60 text-rose-300 inline-flex items-center justify-center cursor-pointer" title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-800">
                <span className="font-bold text-slate-300 uppercase text-[10px]">Built-in Templates (hide/show only)</span>
                {ISSUE_STARTER_TEMPLATES.map((bt: IssueStarterTemplate) => {
                  const isHidden = hiddenBuiltins.includes(bt.key)
                  return (
                    <div key={bt.key} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                      <span className={`font-semibold ${isHidden ? "line-through text-slate-500" : "text-slate-200"}`}>{bt.label}</span>
                      <button
                        type="button"
                        onClick={() => toggleBuiltin(bt.key)}
                        className="h-7 px-2.5 rounded-lg bg-slate-800 text-slate-300 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isHidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        {isHidden ? "Show" : "Hide"}
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
