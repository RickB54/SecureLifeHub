"use client"

import React, { useState, useMemo, useEffect, useRef } from "react"
import {
  Search,
  X,
  Copy,
  Check,
  Eye,
  EyeOff,
  ExternalLink,
  ArrowLeft,
  Zap,
  HelpCircle,
  Loader2,
  ShieldCheck,
} from "lucide-react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/components/auth-provider"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

interface MobileQuickFillModalProps {
  open: boolean
  onClose: () => void
  records: any[]
  fetchItemDetails?: (id: string) => Promise<any>
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {}
  // Fallback for iOS Safari / older mobile browsers
  try {
    const ta = document.createElement("textarea")
    ta.value = text
    ta.setAttribute("readonly", "")
    ta.style.position = "fixed"
    ta.style.top = "-9999px"
    ta.style.opacity = "0"
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand("copy")
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export function MobileQuickFillModal({
  open,
  onClose,
  records,
  fetchItemDetails,
}: MobileQuickFillModalProps) {
  const { user, isAdmin, getAppAccess } = useAuth()
  const [query, setQuery] = useState("")
  const [selectedSummary, setSelectedSummary] = useState<any | null>(null)
  const [loadedDetail, setLoadedDetail] = useState<any | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [copiedField, setCopiedField] = useState<"username" | "password" | null>(null)

  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const hasVaultAccess = isAdmin || getAppAccess("passwords") !== "none"

  useEffect(() => {
    if (!open) {
      setQuery("")
      setSelectedSummary(null)
      setLoadedDetail(null)
      setRevealed(false)
      setCopiedField(null)
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
    }
  }, [open])

  useEffect(() => {
    return () => {
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
      if (clipTimerRef.current) clearTimeout(clipTimerRef.current)
    }
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const active = (records || []).filter((r) => !r.is_archived && !r.isArchived)
    const list = q
      ? active.filter((r) => {
          const hay = [r.title || "", r.username || "", r.website || "", r.category || ""]
            .join(" ")
            .toLowerCase()
          return hay.includes(q)
        })
      : active
    return [...list].sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")))
  }, [records, query])

  if (!open || !hasVaultAccess) return null

  const handleSelectItem = async (item: any) => {
    setSelectedSummary(item)
    setLoadedDetail(null)
    setRevealed(false)
    setCopiedField(null)
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current)

    // If details are already loaded in memory, reuse them with zero network call
    if (item._detailsLoaded && item.password !== undefined) {
      setLoadedDetail(item)
      return
    }

    setLoadingDetail(true)
    try {
      if (fetchItemDetails) {
        const res = await fetchItemDetails(item.id)
        if (res) {
          setLoadedDetail(res)
          return
        }
      }
      if (user?.id) {
        // Minimal-egress single-row fetch of only the needed columns
        const { data, error } = await supabase
          .from("vault_items")
          .select("id, title, username, password, website")
          .eq("user_id", user.id)
          .eq("id", item.id)
          .maybeSingle()
        if (!error && data) {
          setLoadedDetail(data)
          return
        }
      }
      toast.error("Could not load login details.")
    } finally {
      setLoadingDetail(false)
    }
  }

  const handleCopy = async (value: string, field: "username" | "password") => {
    if (!value) return
    const ok = await copyTextSafe(value)
    if (!ok) {
      toast.error("Could not copy to clipboard.")
      return
    }
    setCopiedField(field)
    toast.success(`${field === "password" ? "Password" : "Username"} copied — clipboard clears in 30s`)
    setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 2000)

    if (clipTimerRef.current) clearTimeout(clipTimerRef.current)
    clipTimerRef.current = setTimeout(async () => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          const cur = await navigator.clipboard.readText().catch(() => null)
          if (cur === null || cur === value) {
            await navigator.clipboard.writeText("")
          }
        }
      } catch {}
    }, 30000)
  }

  const handleToggleReveal = () => {
    setRevealed((prev) => {
      const next = !prev
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
      if (next) {
        revealTimerRef.current = setTimeout(() => {
          setRevealed(false)
        }, 15000)
      }
      return next
    })
  }

  const handleOpenSite = (website?: string) => {
    if (!website) return
    const url = /^https?:\/\//i.test(website) ? website : `https://${website}`
    window.open(url, "_blank", "noopener,noreferrer")
  }

  const activeItem = loadedDetail || selectedSummary

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile Quick Fill"
      className="fixed inset-0 z-[70] bg-slate-950/98 text-white flex flex-col h-[100dvh]"
    >
      {/* Top Bar */}
      <div className="shrink-0 px-4 py-3 border-b border-white/10 bg-slate-900/95 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {selectedSummary ? (
            <button
              type="button"
              onClick={() => {
                setSelectedSummary(null)
                setLoadedDetail(null)
                setRevealed(false)
                if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
              }}
              aria-label="Back to search"
              className="h-10 w-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <div className="h-9 w-9 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300 shrink-0">
              <Zap className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-black tracking-tight text-white truncate">
              {selectedSummary ? activeItem?.title || "Login" : "Quick Fill"}
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              {selectedSummary
                ? "Tap to copy · Clipboard auto-clears in 30s"
                : "Phone-friendly copy & launch for Android & iPhone"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <HealthTooltip content="Search your Vault, tap a login, then tap big buttons to Copy username, Copy password (masked, 15s Reveal, 30s clipboard clear), and Open site. Loads only the item you tap.">
            <button
              type="button"
              aria-label="How Quick Fill works"
              className="h-10 w-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </HealthTooltip>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Fill"
            className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <X className="h-4 w-4" /> Done
          </button>
        </div>
      </div>

      {/* Body */}
      {!selectedSummary ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Search Input */}
          <div className="p-3 border-b border-white/10 bg-slate-900/60 shrink-0">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search site, title, or username..."
                className="w-full h-12 pl-10 pr-10 rounded-xl bg-slate-950 border border-slate-700 focus:border-blue-500 text-base text-white placeholder-slate-500 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Results List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {filtered.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-400">
                {query ? "No matching logins found." : "No logins saved in your Vault yet."}
              </div>
            ) : (
              filtered.slice(0, 100).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className="w-full min-h-[60px] px-4 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800/90 active:scale-[0.99] border border-white/10 text-left flex items-center justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white break-words leading-snug">
                      {item.title || "Untitled"}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {item.username || item.website || "Tap to open"}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-400/30 text-[11px] font-bold text-blue-300 shrink-0">
                    Fill →
                  </span>
                </button>
              ))
            )}
            {filtered.length > 100 && (
              <div className="text-center text-xs text-slate-500 py-3">
                Showing first 100 of {filtered.length} — type in Search to narrow down.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loadingDetail ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400 text-sm">
              <Loader2 className="h-7 w-7 animate-spin text-blue-400" />
              <span>Loading credentials securely...</span>
            </div>
          ) : (
            <>
              {/* Username Card + Big Copy Button */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-white/10 space-y-3">
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Username / Email
                </div>
                <div className="text-base font-semibold text-white break-all">
                  {activeItem?.username || "—"}
                </div>
                <button
                  type="button"
                  disabled={!activeItem?.username}
                  onClick={() => handleCopy(activeItem.username, "username")}
                  className="w-full min-h-[52px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/10 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.99] cursor-pointer"
                >
                  {copiedField === "username" ? (
                    <>
                      <Check className="h-5 w-5 text-emerald-400" /> Copied Username
                    </>
                  ) : (
                    <>
                      <Copy className="h-5 w-5 text-blue-400" /> Copy Username
                    </>
                  )}
                </button>
              </div>

              {/* Password Card + Reveal (15s) + Big Copy Button (30s clipboard clear) */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Password
                  </span>
                  {activeItem?.password && (
                    <button
                      type="button"
                      onClick={handleToggleReveal}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {revealed ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5 text-amber-300" /> Hide
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-blue-300" /> Reveal (15s)
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="text-base font-mono text-white break-all tracking-wider">
                  {activeItem?.password ? (revealed ? activeItem.password : "••••••••••••") : "—"}
                </div>
                <button
                  type="button"
                  disabled={!activeItem?.password}
                  onClick={() => handleCopy(activeItem.password, "password")}
                  className="w-full min-h-[54px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 active:scale-[0.99] cursor-pointer"
                >
                  {copiedField === "password" ? (
                    <>
                      <Check className="h-5 w-5 text-emerald-200" /> Copied Password
                    </>
                  ) : (
                    <>
                      <Copy className="h-5 w-5" /> Copy Password
                    </>
                  )}
                </button>
              </div>

              {/* Open Site Button */}
              {activeItem?.website && (
                <button
                  type="button"
                  onClick={() => handleOpenSite(activeItem.website)}
                  className="w-full min-h-[52px] rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ExternalLink className="h-5 w-5" /> Open {activeItem.website.replace(/^https?:\/\//i, "").split("/")[0]}
                </button>
              )}

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center gap-2 text-[11px] text-slate-400">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Loaded on demand for this item only. Revealed passwords auto-hide in 15s; copied text clears in 30s.</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
