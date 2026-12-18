"use client"

import React, { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { splitWriteupSections } from "@/lib/health-markdown"

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(text.slice(last, m.index))
    }
    const tok = m[0]
    if (tok.startsWith("**") || tok.startsWith("__")) {
      parts.push(
        <strong key={k++} className="font-bold text-white">
          {tok.slice(2, -2)}
        </strong>
      )
    } else if (tok.startsWith("*")) {
      parts.push(
        <em key={k++} className="italic text-slate-200">
          {tok.slice(1, -1)}
        </em>
      )
    } else if (tok.startsWith("`")) {
      parts.push(
        <code key={k++} className="px-1 py-0.5 rounded bg-slate-800 text-cyan-200 text-[0.9em]">
          {tok.slice(1, -1)}
        </code>
      )
    }
    last = re.lastIndex
  }
  if (last < text.length) {
    parts.push(text.slice(last))
  }
  return parts
}

export function MarkdownView({
  content,
  className = "",
}: {
  content?: string | null
  className?: string
}) {
  const raw = String(content || "").replace(/\r\n/g, "\n").trim()
  if (!raw) return null

  const lines = raw.split("\n")
  const blocks: React.ReactNode[] = []
  let listBuf: string[] = []
  let keyIdx = 0

  const flushList = () => {
    if (listBuf.length === 0) return
    blocks.push(
      <ul key={`ul-${keyIdx++}`} className="list-disc pl-5 space-y-1 text-slate-200">
        {listBuf.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    )
    listBuf = []
  }

  for (const line of lines) {
    const t = line.trim()
    if (!t) {
      flushList()
      continue
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(t)
    if (h) {
      flushList()
      const lvl = h[1].length
      if (lvl === 1) {
        blocks.push(
          <h3 key={`h-${keyIdx++}`} className="text-base font-black text-white pt-2">
            {renderInline(h[2])}
          </h3>
        )
      } else if (lvl === 2) {
        blocks.push(
          <h4 key={`h-${keyIdx++}`} className="text-sm font-black text-sky-200 pt-1.5">
            {renderInline(h[2])}
          </h4>
        )
      } else {
        blocks.push(
          <h5 key={`h-${keyIdx++}`} className="text-xs font-bold uppercase tracking-wider text-slate-300 pt-1">
            {renderInline(h[2])}
          </h5>
        )
      }
      continue
    }
    const b = /^[-*•]\s+(.+)$/.exec(t)
    if (b) {
      listBuf.push(b[1])
      continue
    }
    flushList()
    blocks.push(
      <p key={`p-${keyIdx++}`} className="leading-relaxed text-slate-200">
        {renderInline(t)}
      </p>
    )
  }
  flushList()

  return <div className={`space-y-1.5 text-sm break-words ${className}`}>{blocks}</div>
}

export function CollapsibleWriteupSections({
  markdown,
  defaultOpen = true,
}: {
  markdown?: string | null
  defaultOpen?: boolean
}) {
  const sections = splitWriteupSections(markdown || "")
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({})

  if (sections.length === 0) return null

  const isOpen = (id: string) => (id in openMap ? openMap[id] : defaultOpen)

  return (
    <div className="space-y-2">
      {sections.map((sec) => {
        const expanded = isOpen(sec.id)
        return (
          <div key={sec.id} className="rounded-xl bg-slate-950/60 border border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenMap((prev) => ({ ...prev, [sec.id]: !expanded }))}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
              aria-expanded={expanded}
            >
              <span className="text-xs font-bold text-sky-200 flex items-center gap-1.5">
                {expanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                )}
                <span>{sec.heading}</span>
              </span>
            </button>
            {expanded && sec.body && (
              <div className="px-3 pb-3 pt-1 border-t border-slate-800/70">
                <MarkdownView content={sec.body} className="text-xs" />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function MarkdownWriteupEditor({
  value,
  onChange,
  placeholder = "## Background\nDescribe the history, symptoms, patterns, and notes in plain text or markdown (**bold**, - bullets, ## headings)...",
  minRows = 5,
}: {
  value: string
  onChange: (next: string) => void
  placeholder?: string
  minRows?: number
}) {
  const [tab, setTab] = useState<"edit" | "preview">("edit")
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (tab !== "edit" || !textareaRef.current) return
    const el = textareaRef.current
    el.style.height = "auto"
    el.style.height = `${Math.max(120, el.scrollHeight)}px`
  }, [value, tab])

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-950/60 overflow-hidden">
      <div className="flex items-center justify-between px-2.5 py-1.5 bg-slate-900/90 border-b border-slate-800">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab("edit")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
              tab === "edit" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setTab("preview")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
              tab === "preview" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Preview
          </button>
        </div>
        <span className="text-[10px] text-slate-400 hidden sm:inline">
          Supports ## headings, **bold**, and - bullets
        </span>
      </div>
      {tab === "edit" ? (
        <textarea
          ref={textareaRef}
          rows={minRows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full p-3 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none resize-none leading-relaxed overflow-hidden"
        />
      ) : (
        <div className="p-3 min-h-[120px] max-h-[420px] overflow-y-auto">
          {value.trim() ? (
            <MarkdownView content={value} className="text-xs" />
          ) : (
            <p className="text-xs text-slate-500 italic">Nothing to preview yet. Switch to Edit to write.</p>
          )}
        </div>
      )}
    </div>
  )
}
