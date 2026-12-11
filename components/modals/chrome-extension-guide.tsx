"use client"

import React, { useMemo } from "react"
import { ArrowUp, Printer } from "lucide-react"
import {
  GUIDE_VERSION,
  GUIDE_TITLE,
  GUIDE_INTRO,
  GUIDE_SECTIONS,
  type GuideSection,
} from "@/shared/chrome-extension-guide-data"

const ACCENT_STYLES: Record<GuideSection["accent"], { card: string; title: string }> = {
  blue: { card: "bg-white/[0.03] border-white/10", title: "text-blue-400" },
  amber: { card: "bg-amber-500/10 border-amber-500/25", title: "text-amber-300" },
  emerald: { card: "bg-emerald-500/5 border-emerald-500/20", title: "text-emerald-300" },
  purple: { card: "bg-purple-500/5 border-purple-500/20", title: "text-purple-300" },
  rose: { card: "bg-rose-500/5 border-rose-500/20", title: "text-rose-300" },
  cyan: { card: "bg-cyan-500/5 border-cyan-500/20", title: "text-cyan-300" },
}

function jumpToSection(id: string) {
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" })
  }
}

function handlePrintGuide() {
  if (typeof window === "undefined") return
  document.body.classList.add("slh-printing-ext-guide")
  const cleanup = () => {
    document.body.classList.remove("slh-printing-ext-guide")
    window.removeEventListener("afterprint", cleanup)
  }
  window.addEventListener("afterprint", cleanup)
  window.print()
  // Safety cleanup in case afterprint does not fire on some mobile browsers
  setTimeout(cleanup, 1500)
}

export function ChromeExtensionGuide() {
  const printedDate = useMemo(
    () =>
      new Date().toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    []
  )

  return (
    <div id="slh-ext-guide-printable" className="space-y-5 text-xs sm:text-sm text-gray-300 leading-relaxed">
      {/* Dedicated print stylesheet: white page, dark text, no buttons, TOC first, page break before each section */}
      <style>{`
        .slh-print-only { display: none; }
        @media print {
          @page { margin: 0.65in; }
          html, body {
            background: #ffffff !important;
            color: #111827 !important;
            height: auto !important;
            overflow: visible !important;
          }
          body.slh-printing-ext-guide * {
            visibility: hidden !important;
          }
          body.slh-printing-ext-guide #slh-ext-guide-printable,
          body.slh-printing-ext-guide #slh-ext-guide-printable * {
            visibility: visible !important;
          }
          body.slh-printing-ext-guide #slh-ext-guide-printable {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #111827 !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
            height: auto !important;
            z-index: 999999 !important;
          }
          body.slh-printing-ext-guide .slh-no-print {
            display: none !important;
          }
          body.slh-printing-ext-guide .slh-print-only {
            display: block !important;
          }
          body.slh-printing-ext-guide #slh-ext-guide-printable section,
          body.slh-printing-ext-guide #slh-ext-guide-printable div {
            background: #ffffff !important;
            color: #111827 !important;
            border-color: #d1d5db !important;
            box-shadow: none !important;
          }
          body.slh-printing-ext-guide #slh-ext-guide-printable h1,
          body.slh-printing-ext-guide #slh-ext-guide-printable h2,
          body.slh-printing-ext-guide #slh-ext-guide-printable h3,
          body.slh-printing-ext-guide #slh-ext-guide-printable strong {
            color: #0f172a !important;
          }
          body.slh-printing-ext-guide #slh-ext-guide-printable p,
          body.slh-printing-ext-guide #slh-ext-guide-printable li,
          body.slh-printing-ext-guide #slh-ext-guide-printable span {
            color: #1f2937 !important;
          }
          body.slh-printing-ext-guide .slh-print-section {
            break-before: page !important;
            page-break-before: always !important;
          }
        }
      `}</style>

      {/* Print-only Header (Title, Version, Date) */}
      <div className="slh-print-only pb-4 mb-4 border-b-2 border-gray-300">
        <h1 className="text-2xl font-black text-black">{GUIDE_TITLE}</h1>
        <p className="text-xs text-gray-700 mt-1">
          Version {GUIDE_VERSION} • Printed {printedDate} • SecureLifeHub
        </p>
        <p className="text-sm text-gray-800 mt-2">{GUIDE_INTRO}</p>
      </div>

      {/* Screen Intro Banner + Print / Save as PDF Button */}
      <div id="ext-guide-top" className="slh-no-print p-4 rounded-2xl bg-blue-500/10 border border-blue-500/25 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-black uppercase tracking-wider text-blue-300">
              {GUIDE_TITLE}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-500/20 text-blue-200 border border-blue-400/30">
              {GUIDE_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={handlePrintGuide}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
        <p className="text-gray-200 text-xs sm:text-sm">{GUIDE_INTRO}</p>
      </div>

      {/* Table of Contents (Interactive on screen, clean list on print) */}
      <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
        <div className="text-[10px] font-black uppercase tracking-widest text-gray-400">
          Table of Contents
        </div>
        {/* Screen jump pills */}
        <div className="slh-no-print flex flex-wrap gap-1.5">
          {GUIDE_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => jumpToSection(sec.id)}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-blue-500/20 border border-white/10 hover:border-blue-400/40 text-[11px] font-bold text-gray-200 hover:text-white transition-colors cursor-pointer"
            >
              {sec.shortLabel}
            </button>
          ))}
        </div>
        {/* Print numbered TOC */}
        <ol className="slh-print-only list-decimal pl-5 space-y-1 text-sm">
          {GUIDE_SECTIONS.map((sec) => (
            <li key={sec.id}>{sec.title}</li>
          ))}
        </ol>
      </div>

      {/* Guide Sections */}
      {GUIDE_SECTIONS.map((sec) => {
        const style = ACCENT_STYLES[sec.accent] || ACCENT_STYLES.blue
        return (
          <section
            key={sec.id}
            id={sec.id}
            className={`slh-print-section scroll-mt-4 p-4 rounded-2xl border space-y-2.5 ${style.card}`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className={`text-sm sm:text-base font-black uppercase tracking-wide ${style.title}`}>
                {sec.title}
              </h3>
              <button
                type="button"
                onClick={() => jumpToSection("ext-guide-top")}
                className="slh-no-print text-[10px] font-bold text-gray-500 hover:text-gray-200 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 shrink-0 cursor-pointer"
                aria-label="Back to top of guide"
              >
                <ArrowUp className="h-3 w-3" /> Top
              </button>
            </div>

            {sec.paragraphs?.map((p, idx) => (
              <p key={idx} className="text-gray-300">
                {p}
              </p>
            ))}

            {sec.bullets && sec.bullets.length > 0 && (
              <ul className="list-disc pl-5 space-y-1.5 text-gray-300">
                {sec.bullets.map((b, idx) => {
                  const colonIdx = b.indexOf(":")
                  if (colonIdx > 0 && colonIdx < 48) {
                    return (
                      <li key={idx}>
                        <strong className="text-white">{b.slice(0, colonIdx + 1)}</strong>
                        {b.slice(colonIdx + 1)}
                      </li>
                    )
                  }
                  return <li key={idx}>{b}</li>
                })}
              </ul>
            )}

            {sec.subBlocks?.map((blk, bIdx) => (
              <div key={bIdx} className="space-y-1">
                <div className="font-bold text-white">{blk.heading}</div>
                {blk.ordered ? (
                  <ol className="list-decimal pl-5 space-y-1 text-gray-300">
                    {blk.items.map((it, i) => (
                      <li key={i}>{it}</li>
                    ))}
                  </ol>
                ) : (
                  <ul className="list-disc pl-5 space-y-1 text-gray-300">
                    {blk.items.map((it, i) => (
                      <li key={i}>{it}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}

            {sec.warning && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-100">
                {sec.warning}
              </div>
            )}

            {sec.whatYoullSee && (
              <div className="mt-2 p-3 rounded-xl bg-black/35 border border-white/10 text-xs text-gray-300">
                <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300 block mb-1">
                  What you&apos;ll see
                </span>
                {sec.whatYoullSee}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
