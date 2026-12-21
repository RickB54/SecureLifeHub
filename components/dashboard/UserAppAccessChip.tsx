"use client"

import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, ChevronRight } from "lucide-react"
import { ModuleIcon } from "@/components/module-icon"
import type { UserAppAccessSummary } from "@/lib/user-app-access"

export function UserAppAccessChip({
  summary,
  notLoaded = false,
  label,
}: {
  summary: UserAppAccessSummary
  notLoaded?: boolean
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [showNoAccess, setShowNoAccess] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const popRef = useRef<HTMLDivElement | null>(null)

  const updatePos = () => {
    const el = btnRef.current
    if (!el || typeof window === "undefined") return
    const r = el.getBoundingClientRect()
    const popW = Math.min(280, window.innerWidth - 24)
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.left))
    const spaceBelow = window.innerHeight - r.bottom
    const top = spaceBelow >= 200 ? r.bottom + 6 : Math.max(12, r.top - 220)
    setPos({ top, left })
  }

  useEffect(() => {
    if (!open) return
    updatePos()
    const onDocClick = (e: MouseEvent) => {
      if (
        btnRef.current?.contains(e.target as Node) ||
        popRef.current?.contains(e.target as Node)
      ) {
        return
      }
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    const onScroll = () => updatePos()
    document.addEventListener("mousedown", onDocClick)
    window.addEventListener("keydown", onKey)
    window.addEventListener("scroll", onScroll, true)
    window.addEventListener("resize", updatePos)
    return () => {
      document.removeEventListener("mousedown", onDocClick)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", updatePos)
    }
  }, [open])

  const chipText = notLoaded
    ? "Tap Check now to load"
    : summary.isAdmin
      ? "All apps"
      : summary.totalAllowed === 0
        ? "No access"
        : `${summary.totalAllowed} apps`

  const chipCls = summary.isAdmin
    ? "bg-amber-500/20 border-amber-400/35 text-amber-200"
    : summary.totalAllowed === 0 || notLoaded
      ? "bg-slate-800 border-slate-700 text-slate-400"
      : "bg-cyan-500/15 border-cyan-400/30 text-cyan-200"

  return (
    <span
      className="relative inline-flex shrink-0"
      onMouseEnter={() => {
        if (typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches) {
          setOpen(true)
        }
      }}
      onMouseLeave={() => {
        if (typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches) {
          setOpen(false)
        }
      }}
    >
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        onFocus={() => setOpen(true)}
        aria-label={label || `App access: ${chipText}`}
        aria-expanded={open}
        className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold shrink-0 cursor-pointer whitespace-nowrap ${chipCls}`}
      >
        <span>{chipText}</span>
        {!notLoaded && !summary.isAdmin && summary.viewCount > 0 && (
          <span className="hidden sm:inline font-normal opacity-85"> ({summary.viewCount} view only)</span>
        )}
      </button>

      {open && typeof document !== "undefined" && pos &&
        createPortal(
          <div
            ref={popRef}
            role="tooltip"
            style={{ top: pos.top, left: pos.left, width: Math.min(280, window.innerWidth - 24) }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[260] max-h-[320px] overflow-y-auto overscroll-contain rounded-xl bg-[#0d111a] border border-slate-700 shadow-2xl p-2.5 space-y-2 text-[11px] text-white"
          >
            {notLoaded ? (
              <div className="text-slate-400 py-1">Tap Check now to load</div>
            ) : (
              <>
                {/* Full control */}
                <div className="space-y-1">
                  <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                    Full control ({summary.full.length})
                  </div>
                  {summary.full.length === 0 ? (
                    <div className="text-[10px] text-slate-500">None</div>
                  ) : (
                    <div className="space-y-0.5">
                      {summary.full.map((a) => (
                        <div key={a.id} className="flex items-center gap-1.5 text-slate-200">
                          <ModuleIcon id={a.id} size={13} badge={false} />
                          <span className="truncate">{a.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* View only */}
                {summary.view.length > 0 && (
                  <div className="space-y-1 pt-1.5 border-t border-slate-800">
                    <div className="text-[10px] font-black uppercase tracking-wider text-blue-300">
                      View only ({summary.view.length})
                    </div>
                    <div className="space-y-0.5">
                      {summary.view.map((a) => (
                        <div key={a.id} className="flex items-center gap-1.5 text-slate-200">
                          <ModuleIcon id={a.id} size={13} badge={false} />
                          <span className="truncate">{a.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* No access (collapsed by default) */}
                {summary.none.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowNoAccess((v) => !v)}
                      aria-expanded={showNoAccess}
                      className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showNoAccess ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                      <span>No access ({summary.none.length})</span>
                    </button>
                    {showNoAccess && (
                      <div className="mt-1 space-y-0.5">
                        {summary.none.map((a) => (
                          <div key={a.id} className="flex items-center gap-1.5 text-slate-500">
                            <ModuleIcon id={a.id} size={13} badge={false} dimmed />
                            <span className="truncate">{a.label}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>,
          document.body
        )}
    </span>
  )
}
