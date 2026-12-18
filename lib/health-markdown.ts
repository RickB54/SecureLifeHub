"use client"

/**
 * Pure TypeScript lightweight markdown renderer & heading-section splitter
 * for Health Issues "Full write-up", Detail View, Visit Mode, and PDF export.
 */

export interface WriteupSection {
  id: string
  heading: string
  level: number
  body: string
}

/**
 * Split markdown text by headings (#, ##, ###) into collapsible sections.
 * Text before the first heading becomes an "Overview" section.
 */
export function splitWriteupSections(markdown: string): WriteupSection[] {
  const raw = String(markdown || "").replace(/\r\n/g, "\n").trim()
  if (!raw) return []

  const lines = raw.split("\n")
  const sections: WriteupSection[] = []
  let currentHeading = "Overview"
  let currentLevel = 2
  let buffer: string[] = []

  const flush = () => {
    const body = buffer.join("\n").trim()
    if (body || sections.length > 0 || currentHeading !== "Overview") {
      if (body || currentHeading !== "Overview") {
        sections.push({
          id: `sec-${sections.length}-${currentHeading.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}`,
          heading: currentHeading,
          level: currentLevel,
          body,
        })
      }
    }
    buffer = []
  }

  for (const line of lines) {
    const m = /^(#{1,3})\s+(.+?)\s*$/.exec(line)
    if (m) {
      flush()
      currentLevel = m[1].length
      currentHeading = m[2].trim()
    } else {
      buffer.push(line)
    }
  }
  flush()

  return sections
}

/**
 * Reassemble sections back into clean markdown.
 */
export function joinWriteupSections(sections: WriteupSection[]): string {
  return sections
    .map((s) => {
      const hashes = "#".repeat(Math.min(3, Math.max(1, s.level || 2)))
      const heading = s.heading.trim()
      const body = s.body.trim()
      if (!heading || heading === "Overview") {
        return body
      }
      return body ? `${hashes} ${heading}\n\n${body}` : `${hashes} ${heading}`
    })
    .filter(Boolean)
    .join("\n\n")
}

/**
 * Strip markdown syntax (#, **, *, `, bullets) for compact card previews,
 * Visit Mode one-liners, and plain-text search.
 */
export function stripMarkdown(md?: string | null): string {
  if (!md) return ""
  return String(md)
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Escape HTML special characters before converting markdown to safe HTML (for Print / PDF).
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function formatInlineHtml(line: string): string {
  return escapeHtml(line)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>")
}

/**
 * Render safe HTML from markdown for Print / PDF output (never passes raw # or **).
 */
export function markdownToSafeHtml(markdown?: string | null): string {
  const raw = String(markdown || "").replace(/\r\n/g, "\n").trim()
  if (!raw) return ""

  const lines = raw.split("\n")
  const out: string[] = []
  let inList = false

  const closeList = () => {
    if (inList) {
      out.push("</ul>")
      inList = false
    }
  }

  for (const line of lines) {
    const t = line.trim()
    if (!t) {
      closeList()
      continue
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(t)
    if (h) {
      closeList()
      const lvl = Math.min(4, h[1].length + 1)
      out.push(`<h${lvl} style="margin:10px 0 4px;font-weight:700;">${formatInlineHtml(h[2])}</h${lvl}>`)
      continue
    }
    const b = /^[-*•]\s+(.+)$/.exec(t)
    if (b) {
      if (!inList) {
        out.push('<ul style="margin:4px 0 8px 18px;padding:0;">')
        inList = true
      }
      out.push(`<li style="margin:2px 0;">${formatInlineHtml(b[1])}</li>`)
      continue
    }
    closeList()
    out.push(`<p style="margin:4px 0 6px;line-height:1.45;">${formatInlineHtml(t)}</p>`)
  }
  closeList()
  return out.join("\n")
}
