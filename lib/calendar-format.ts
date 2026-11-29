"use client"

import DOMPurify from "dompurify"

/**
 * Splits a YYYY-MM-DD date string safely without ever calling new Date("YYYY-MM-DD").
 */
export function parseLocalDateParts(dateKey: string): Date | null {
  const m = String(dateKey || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/**
 * "2026-11-29" -> "Sunday, November 29, 2026"
 */
export function formatFriendlyDayHeading(dateKey: string): string {
  const d = parseLocalDateParts(dateKey)
  if (!d) return dateKey
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  })
}

/**
 * "2026-12-03" -> "Thu, Dec 3"
 */
export function formatShortWeekdayDate(dateKey: string): string {
  const d = parseLocalDateParts(dateKey)
  if (!d) return dateKey
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  })
}

function formatTimeNoAmPm(d: Date): string {
  const h = d.getHours() % 12 || 12
  const m = String(d.getMinutes()).padStart(2, "0")
  return `${h}:${m}`
}

function formatTimeWithAmPm(d: Date): string {
  const period = d.getHours() >= 12 ? "PM" : "AM"
  return `${formatTimeNoAmPm(d)} ${period}`
}

export function formatDurationLabel(startMs: number, endMs: number): string | null {
  const diffMins = Math.round((endMs - startMs) / 60000)
  if (!Number.isFinite(diffMins) || diffMins <= 0) return null
  const hrs = Math.floor(diffMins / 60)
  const mins = diffMins % 60
  if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`
  if (hrs > 0) return `${hrs} hr${hrs === 1 ? "" : "s"}`
  return `${mins} min`
}

/**
 * Friendly event date/time range:
 * - Timed same day: "Thu, Dec 3 - 4:00 to 5:00 PM"
 * - All day single day: "Thu, Dec 3 - All day"
 * - Multi-day all day: "Thu, Dec 3 – Sat, Dec 5 - All day"
 * - Multi-day timed: "Thu, Dec 3, 4:00 PM – Fri, Dec 4, 10:00 AM"
 */
export function formatFriendlyEventRange(
  startRaw?: string | null,
  endRaw?: string | null,
  allDay = false
): { label: string; duration: string | null } {
  if (!startRaw) return { label: "", duration: null }
  const startStr = String(startRaw).trim()

  if (allDay || /^\d{4}-\d{2}-\d{2}$/.test(startStr)) {
    const startKey = startStr.slice(0, 10)
    const startLabel = formatShortWeekdayDate(startKey)
    if (endRaw && /^\d{4}-\d{2}-\d{2}/.test(String(endRaw))) {
      const endKey = String(endRaw).slice(0, 10)
      const startD = parseLocalDateParts(startKey)
      const endD = parseLocalDateParts(endKey)
      if (startD && endD) {
        // Google all-day end.date is exclusive; subtract 1 day for inclusive display
        const inclusiveEnd = new Date(endD.getFullYear(), endD.getMonth(), endD.getDate() - 1)
        const inclusiveKey = `${inclusiveEnd.getFullYear()}-${String(inclusiveEnd.getMonth() + 1).padStart(2, "0")}-${String(inclusiveEnd.getDate()).padStart(2, "0")}`
        if (inclusiveKey > startKey) {
          return {
            label: `${startLabel} – ${formatShortWeekdayDate(inclusiveKey)} - All day`,
            duration: null,
          }
        }
      }
    }
    return { label: `${startLabel} - All day`, duration: null }
  }

  const startD = new Date(startStr)
  if (isNaN(startD.getTime())) return { label: startStr, duration: null }

  const startDateKey = `${startD.getFullYear()}-${String(startD.getMonth() + 1).padStart(2, "0")}-${String(startD.getDate()).padStart(2, "0")}`
  const startDayLabel = formatShortWeekdayDate(startDateKey)

  if (!endRaw) {
    return { label: `${startDayLabel} - ${formatTimeWithAmPm(startD)}`, duration: null }
  }

  const endD = new Date(String(endRaw))
  if (isNaN(endD.getTime())) {
    return { label: `${startDayLabel} - ${formatTimeWithAmPm(startD)}`, duration: null }
  }

  const endDateKey = `${endD.getFullYear()}-${String(endD.getMonth() + 1).padStart(2, "0")}-${String(endD.getDate()).padStart(2, "0")}`
  const duration = formatDurationLabel(startD.getTime(), endD.getTime())

  if (endDateKey === startDateKey) {
    const samePeriod = (startD.getHours() >= 12) === (endD.getHours() >= 12)
    const startPart = samePeriod ? formatTimeNoAmPm(startD) : formatTimeWithAmPm(startD)
    const endPart = formatTimeWithAmPm(endD)
    return { label: `${startDayLabel} - ${startPart} to ${endPart}`, duration }
  }

  const endDayLabel = formatShortWeekdayDate(endDateKey)
  return {
    label: `${startDayLabel}, ${formatTimeWithAmPm(startD)} – ${endDayLabel}, ${formatTimeWithAmPm(endD)}`,
    duration,
  }
}

export function formatGoogleReminders(reminders?: {
  useDefault?: boolean
  overrides?: Array<{ method: string; minutes: number }>
}): string | null {
  if (!reminders) return null
  if (Array.isArray(reminders.overrides) && reminders.overrides.length > 0) {
    return reminders.overrides
      .map((o) => {
        const mins = o.minutes
        let timeLabel = `${mins} minutes before`
        if (mins === 0) timeLabel = "At time of event"
        else if (mins === 60) timeLabel = "1 hour before"
        else if (mins > 60 && mins % 60 === 0 && mins < 1440) timeLabel = `${mins / 60} hours before`
        else if (mins === 1440) timeLabel = "1 day before"
        else if (mins > 1440 && mins % 1440 === 0) timeLabel = `${mins / 1440} days before`
        const methodSuffix = o.method && o.method !== "popup" ? ` (${o.method})` : ""
        return `${timeLabel}${methodSuffix}`
      })
      .join(", ")
  }
  if (reminders.useDefault) return "Calendar default"
  return null
}

export function isGmailCreatedEvent(ev?: {
  eventType?: string
  sourceUrl?: string
  description?: string
}): boolean {
  if (!ev) return false
  if (ev.eventType === "fromGmail") return true
  if (ev.sourceUrl && ev.sourceUrl.includes("mail.google.com")) return true
  if (ev.description && /created\s+from\s+an\s+email|from\s+gmail/i.test(ev.description)) return true
  return false
}

function decodeHtmlEntities(input: string): string {
  if (typeof document !== "undefined") {
    const txt = document.createElement("textarea")
    txt.innerHTML = input
    return txt.value
  }
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
}

/**
 * Converts a Google event description (HTML or plain text) into clean plain text
 * preserving line breaks, with zero HTML tags and decoded entities.
 */
export function descriptionToPlainText(raw?: string | null): string {
  if (!raw) return ""
  let s = String(raw)
  // Convert block/line-break HTML tags to newlines before stripping tags
  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
  s = decodeHtmlEntities(s)
  return s
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Sanitizes untrusted Google event descriptions with DOMPurify:
 * - Allows ONLY: br, p, h1-h4, b, strong, i, em, u, ul, ol, li, a, span
 * - Strips scripts, styles, iframes, images, and event handlers
 * - Auto-links plain URLs
 * - Converts phone numbers & Google Voice links into tap-to-call tel: links
 * - External links get target="_blank" rel="noopener noreferrer"
 */
export function sanitizeEventDescriptionHtml(raw?: string | null): string {
  if (!raw) return ""
  let html = String(raw).trim()

  // If plain text (no HTML tags), convert newlines to <br>
  const hasHtmlTags = /<\/?[a-z][\s\S]*?>/i.test(html)
  if (!hasHtmlTags) {
    html = html
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r?\n/g, "<br />")
  }

  // Convert Google Voice links into tel: links where a phone number is present
  html = html.replace(
    /<a\b[^>]*href=["']https?:\/\/voice\.google\.com\/[^"']*?(\+?\d[\d\s().-]{8,})[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_m, num, label) => {
      const digits = String(num).replace(/[^\d+]/g, "")
      return `<a href="tel:${digits}">${label}</a>`
    }
  )

  // First sanitize strictly with DOMPurify
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["br", "p", "h1", "h2", "h3", "h4", "b", "strong", "i", "em", "u", "ul", "ol", "li", "a", "span"],
    ALLOWED_ATTR: ["href", "target", "rel"],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["script", "style", "iframe", "img", "object", "embed", "svg"],
  })

  if (typeof document === "undefined") return clean

  // Post-process DOM nodes safely: auto-link plain URLs & phone numbers outside existing <a>, enforce rel/target
  const container = document.createElement("div")
  container.innerHTML = clean

  const walkTextNodes = (node: Node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement
      if (el.tagName === "A") {
        const href = el.getAttribute("href") || ""
        if (/^https?:\/\//i.test(href)) {
          el.setAttribute("target", "_blank")
          el.setAttribute("rel", "noopener noreferrer")
        } else if (!/^tel:|^mailto:/i.test(href)) {
          el.removeAttribute("href")
        }
        return
      }
      Array.from(node.childNodes).forEach(walkTextNodes)
      return
    }

    if (node.nodeType === Node.TEXT_NODE && node.nodeValue) {
      const text = node.nodeValue
      const tokenRe = /(https?:\/\/[^\s<>"']+|(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4})/g
      if (!tokenRe.test(text)) return
      tokenRe.lastIndex = 0
      const frag = document.createDocumentFragment()
      let lastIdx = 0
      let match: RegExpExecArray | null
      while ((match = tokenRe.exec(text)) !== null) {
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)))
        }
        const token = match[0]
        const a = document.createElement("a")
        if (/^https?:\/\//i.test(token)) {
          a.href = token
          a.target = "_blank"
          a.rel = "noopener noreferrer"
          a.textContent = token
        } else {
          const digits = token.replace(/[^\d+]/g, "")
          a.href = `tel:${digits}`
          a.textContent = token
        }
        frag.appendChild(a)
        lastIdx = match.index + token.length
      }
      if (lastIdx < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIdx)))
      }
      node.parentNode?.replaceChild(frag, node)
    }
  }

  Array.from(container.childNodes).forEach(walkTextNodes)

  // Final DOMPurify pass to guarantee zero unsafe attributes/tags
  return DOMPurify.sanitize(container.innerHTML, {
    ALLOWED_TAGS: ["br", "p", "h1", "h2", "h3", "h4", "b", "strong", "i", "em", "u", "ul", "ol", "li", "a", "span"],
    ALLOWED_ATTR: ["href", "target", "rel"],
    ALLOW_DATA_ATTR: false,
  })
}
