"use client"

import React from "react"
import { ArrowLeft, Printer } from "lucide-react"
import {
  PILLBOX_DAYS,
  getVisibleRows,
  type PillBoxDisplayItem,
  type PillBoxRowOrder,
  type PillBoxTimeSlot,
} from "@/lib/pillbox"
import { PillSvg } from "./pill-svg"

export interface PillBoxFillGuideProps {
  title: string
  subtitle?: string
  includeAfternoon: boolean
  rowOrder?: PillBoxRowOrder
  compartmentMap: Record<string, PillBoxDisplayItem[]>
  onBack: () => void
}

const SLOT_LABELS: Record<PillBoxTimeSlot, string> = {
  morning: "Morning (AM — Blue)",
  afternoon: "Afternoon (Yellow)",
  night: "Night (PM — Purple)",
}

export function PillBoxFillGuide({
  title,
  subtitle,
  includeAfternoon,
  rowOrder = "morning_first",
  compartmentMap,
  onBack,
}: PillBoxFillGuideProps) {
  const orderedSlots: PillBoxTimeSlot[] = getVisibleRows(includeAfternoon, rowOrder)

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print()
    }
  }

  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #pillbox-fill-guide-printable,
          #pillbox-fill-guide-printable * {
            visibility: visible !important;
          }
          #pillbox-fill-guide-printable {
            position: fixed !important;
            inset: 0 !important;
            background: #ffffff !important;
            color: #111827 !important;
            padding: 18px !important;
            overflow: visible !important;
            z-index: 99999 !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Pill Box</span>
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print Fill Guide</span>
        </button>
      </div>

      <div
        id="pillbox-fill-guide-printable"
        className="rounded-2xl bg-white text-slate-900 p-4 sm:p-6 border border-slate-300 space-y-4"
      >
        <div className="border-b border-slate-300 pb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-slate-900">{title} — Weekly Fill Guide</h3>
            {subtitle && <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>}
          </div>
          <p className="text-[11px] text-slate-600">
            Planning and reminder tool only. Always follow your doctor&apos;s and pharmacist&apos;s instructions.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {PILLBOX_DAYS.map((day) => {
            const hasAny = orderedSlots.some(
              (s) => (compartmentMap[`${day.index}:${s}`] || []).length > 0
            )
            return (
              <div
                key={`guide-${day.index}`}
                className="rounded-xl border border-slate-300 p-3 break-inside-avoid bg-slate-50/70"
              >
                <div className="text-sm font-black uppercase tracking-wide text-slate-900 border-b border-slate-200 pb-1.5 mb-2">
                  {day.full} ({day.short})
                </div>
                {!hasAny ? (
                  <p className="text-xs text-slate-500 italic">No pills assigned</p>
                ) : (
                  <div className="space-y-2.5">
                    {orderedSlots.map((slot) => {
                      const items = compartmentMap[`${day.index}:${slot}`] || []
                      if (items.length === 0) return null
                      return (
                        <div key={`${day.index}-${slot}`} className="space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            {SLOT_LABELS[slot]}
                          </div>
                          <ul className="space-y-1">
                            {items.map((item) => {
                              const fullMedLabel = `${item.name}${item.strength ? ` ${item.strength}` : ""}`
                              return (
                              <li
                                key={`fg-${day.index}-${slot}-${item.id}`}
                                className="flex items-start gap-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg px-2.5 py-2"
                              >
                                <span
                                  className="h-4 w-4 mt-0.5 rounded border border-slate-400 shrink-0 inline-block"
                                  aria-hidden="true"
                                />
                                <span className="shrink-0 mt-0.5">
                                  <PillSvg
                                    shape={item.shape}
                                    primaryColor={item.primaryColor}
                                    secondaryColor={item.secondaryColor}
                                    labelColor={item.labelColor}
                                    imprint={item.imprint}
                                    size={24}
                                  />
                                </span>
                                <span
                                  title={fullMedLabel}
                                  aria-label={fullMedLabel}
                                  className="font-bold leading-snug break-words min-w-0 flex-1"
                                >
                                  {item.name}
                                  {item.strength && (
                                    <span className="text-slate-600 font-semibold ml-1">{item.strength}</span>
                                  )}
                                  {item.route && (
                                    <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-[10px] font-semibold text-slate-700 align-middle">
                                      {item.route}
                                    </span>
                                  )}
                                </span>
                                <span className="ml-auto font-black text-slate-900 shrink-0 text-xs mt-0.5">
                                  × {item.quantity}
                                </span>
                              </li>
                              )
                            })}
                          </ul>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
