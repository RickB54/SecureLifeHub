"use client"

import React, { useState, useEffect } from "react"
import { X, GitMerge, RefreshCw, CheckCircle2 } from "lucide-react"
import { toast } from "sonner"
import {
  findDuplicateGroups,
  getContactDetail,
  mergeDuplicateGroup,
  type DuplicateGroup,
} from "@/lib/contacts-service"
import {
  buildDisplayName,
  formatBirthdayDisplay,
  mergeContactDrafts,
  type ContactCategory,
  type ContactDraft,
  type ContactFull,
} from "@/lib/contacts-types"

interface ContactsDuplicatesModalProps {
  open: boolean
  userId: string
  categories: ContactCategory[]
  onClose: () => void
  onMerged: () => void
}

export default function ContactsDuplicatesModal({
  open,
  userId,
  categories,
  onClose,
  onMerged,
}: ContactsDuplicatesModalProps) {
  const [loading, setLoading] = useState(false)
  const [groups, setGroups] = useState<DuplicateGroup[]>([])
  const [activeGroup, setActiveGroup] = useState<DuplicateGroup | null>(null)
  const [loadedMembers, setLoadedMembers] = useState<ContactFull[]>([])
  const [keepId, setKeepId] = useState<string>("")
  const [previewDraft, setPreviewDraft] = useState<ContactDraft | null>(null)
  const [merging, setMerging] = useState(false)

  const scan = async () => {
    setLoading(true)
    setActiveGroup(null)
    setLoadedMembers([])
    setPreviewDraft(null)
    try {
      const found = await findDuplicateGroups(userId)
      setGroups(found)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not scan for duplicates")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) scan()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId])

  const openGroupPreview = async (group: DuplicateGroup) => {
    setActiveGroup(group)
    setLoadedMembers([])
    setPreviewDraft(null)
    try {
      const fulls = (
        await Promise.all(group.contacts.map((c) => getContactDetail(userId, c.id, true)))
      ).filter((x): x is ContactFull => Boolean(x))
      setLoadedMembers(fulls)
      if (fulls.length >= 2) {
        const primary = fulls[0]
        setKeepId(primary.id)
        let merged = mergeContactDrafts(primary, fulls[1])
        for (let i = 2; i < fulls.length; i++) {
          merged = mergeContactDrafts({ ...primary, ...merged } as ContactFull, fulls[i])
        }
        setPreviewDraft(merged)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load duplicate details")
    }
  }

  const changeKeepId = (newKeepId: string) => {
    setKeepId(newKeepId)
    const primary = loadedMembers.find((m) => m.id === newKeepId)
    if (!primary) return
    const others = loadedMembers.filter((m) => m.id !== newKeepId)
    let merged: ContactDraft = {
      ...primary,
      birthday_no_year: undefined,
    }
    for (const o of others) {
      merged = mergeContactDrafts(
        {
          ...primary,
          ...merged,
        } as ContactFull,
        o
      )
    }
    setPreviewDraft(merged)
  }

  const handleConfirmMerge = async () => {
    if (!activeGroup || !keepId || !previewDraft) return
    setMerging(true)
    try {
      const dupIds = loadedMembers.map((m) => m.id).filter((id) => id !== keepId)
      await mergeDuplicateGroup(userId, keepId, dupIds, previewDraft, categories)
      toast.success("Merged! Extra copy moved to Trash (recoverable for 30 days).")
      onMerged()
      await scan()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Merge failed")
    } finally {
      setMerging(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <GitMerge className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-semibold">Find &amp; Merge Duplicates</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={scan}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Rescan
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <p className="text-xs text-slate-400">
            Duplicates are never merged automatically. Preview each merge below; the extra copy is moved to
            Trash (recoverable for 30 days), never permanently deleted.
          </p>

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-400">Scanning contacts...</p>
          ) : groups.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <p className="text-sm font-medium text-slate-200">No duplicates found</p>
              <p className="text-xs text-slate-400">Every active contact has a distinct name, email, and phone.</p>
            </div>
          ) : activeGroup && previewDraft ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup(null)
                    setPreviewDraft(null)
                  }}
                  className="text-xs text-cyan-400 hover:text-cyan-300"
                >
                  ← Back to {groups.length} duplicate group{groups.length === 1 ? "" : "s"}
                </button>
                <span className="text-xs text-amber-300">{activeGroup.reason}</span>
              </div>

              {/* Pick primary contact */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {loadedMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => changeKeepId(m.id)}
                    className={`rounded-xl border p-3 text-left text-xs transition ${
                      keepId === m.id
                        ? "border-cyan-500 bg-cyan-500/10"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{m.display_name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          keepId === m.id ? "bg-cyan-600 text-white" : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {keepId === m.id ? "Keep as primary" : "Move to Trash"}
                      </span>
                    </div>
                    {m.company && <div className="mt-1 text-slate-300">{m.company}</div>}
                    <div className="mt-1 text-slate-400">
                      {m.phones.map((p) => p.value).join(", ") || "No phone"}
                    </div>
                    <div className="text-slate-400">
                      {m.emails.map((e) => e.value).join(", ") || "No email"}
                    </div>
                  </button>
                ))}
              </div>

              {/* Merged Preview */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs">
                <div className="mb-2 font-semibold uppercase tracking-wide text-emerald-300">
                  Merged Result Preview
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <span className="text-slate-400">Name:</span>{" "}
                    <span className="font-medium text-white">{buildDisplayName(previewDraft)}</span>
                  </div>
                  {previewDraft.company && (
                    <div>
                      <span className="text-slate-400">Company:</span>{" "}
                      <span className="text-white">{previewDraft.company}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-400">Phones:</span>{" "}
                    <span className="text-slate-200">
                      {previewDraft.phones.map((p) => `${p.label}: ${p.value}`).join(" • ") || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Emails:</span>{" "}
                    <span className="text-slate-200">
                      {previewDraft.emails.map((e) => `${e.label}: ${e.value}`).join(" • ") || "—"}
                    </span>
                  </div>
                  {(() => {
                    const b = formatBirthdayDisplay(
                      previewDraft.birthday,
                      previewDraft.other_dates,
                      previewDraft.birthday_no_year
                    )
                    return b.display ? (
                      <div>
                        <span className="text-slate-400">Birthday:</span>{" "}
                        <span className="text-slate-200">{b.display}</span>
                      </div>
                    ) : null
                  })()}
                  {previewDraft.notes && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-400">Notes:</span>{" "}
                      <span className="whitespace-pre-wrap text-slate-200">{previewDraft.notes}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup(null)
                    setPreviewDraft(null)
                  }}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={merging}
                  onClick={handleConfirmMerge}
                  className="rounded-lg bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  {merging ? "Merging..." : "Confirm Merge (Extra Copy → Trash)"}
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
              {groups.map((g) => (
                <div key={g.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div>
                    <div className="text-sm font-medium text-white">
                      {g.contacts.map((c) => c.display_name).join("  /  ")}
                    </div>
                    <div className="text-xs text-amber-300">
                      {g.contacts.length} contacts • {g.reason}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openGroupPreview(g)}
                    className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                  >
                    Preview Merge
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
