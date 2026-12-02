"use client"

import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { VoiceInputButton } from "./voice-input-button"
import { getVoiceInputEnabled } from "@/lib/voice-dictation"

const EXCLUDED_INPUT_TYPES = new Set([
  "password",
  "email",
  "tel",
  "url",
  "file",
  "date",
  "datetime-local",
  "time",
  "month",
  "week",
  "checkbox",
  "radio",
  "range",
  "hidden",
  "color",
  "submit",
  "button",
  "reset",
  "image",
  "number",
])

const SENSITIVE_OR_EXCLUDED_FIELD_RE =
  /\b(pin|passcode|password|2fa|totp|recovery|api.?key|secret|token|email|e-mail|phone|tel|telephone|fax|url|website|http|portal|member.?id|policy|group.?#|rx.?number|zip|postal|ssn|dob|date of birth|age at diagnosis)\b/i

const NUMERIC_NORMALIZE_RE =
  /\b(vital|blood pressure|bp|glucose|weight|temp|heart rate|pulse|oxygen|spo2|dosage|dose|strength|mg|mcg|lab|value|reading)\b/i

const elementIdMap = new WeakMap<Element, number>()
let nextElementId = 1
function getStableElementKey(el: Element): number {
  let id = elementIdMap.get(el)
  if (!id) {
    id = nextElementId++
    elementIdMap.set(el, id)
  }
  return id
}

function hasManualVoiceButton(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  const parent = el.parentElement
  if (!parent) return false
  // Check adjacent sibling wrapper or single-field wrapper for a manual <VoiceInputButton />
  const nextSib = el.nextElementSibling
  if (
    nextSib &&
    !nextSib.hasAttribute("data-voice-scope-slot") &&
    (nextSib.hasAttribute("data-voice-button") || Boolean(nextSib.querySelector('[data-voice-button="true"]')))
  ) {
    return true
  }
  const prevSib = el.previousElementSibling
  if (
    prevSib &&
    !prevSib.hasAttribute("data-voice-scope-slot") &&
    (prevSib.hasAttribute("data-voice-button") || Boolean(prevSib.querySelector('[data-voice-button="true"]')))
  ) {
    return true
  }
  const inputsInParent = parent.querySelectorAll("input, textarea")
  if (inputsInParent.length === 1) {
    const manualButtons = parent.querySelectorAll('[data-voice-button="true"]')
    for (const btn of Array.from(manualButtons)) {
      if (!btn.closest('[data-voice-scope-slot="true"]')) return true
    }
  }
  return false
}

function isEligibleHealthField(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false
  if (!el.isConnected) return false
  if (el.disabled || el.readOnly || el.hidden) return false
  if (el.dataset.voiceExclude === "true" || el.dataset.voiceAttached === "true") return false
  if (el.closest('[data-voice-exclude="true"]')) return false
  if (el.closest('[data-pin-screen="true"]')) return false
  if (el.closest('[hidden], [aria-hidden="true"]')) return false

  if (el instanceof HTMLInputElement) {
    const t = (el.type || "text").toLowerCase()
    if (EXCLUDED_INPUT_TYPES.has(t)) return false
  }

  const descriptor = `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""}`
  if (SENSITIVE_OR_EXCLUDED_FIELD_RE.test(descriptor)) return false

  // Reject hidden, collapsed, or zero-size elements (offsetParent is null if element or any ancestor is display:none)
  if (el.offsetParent === null) return false
  const rect = el.getBoundingClientRect()
  if (rect.width < 90 || rect.height < 20) return false
  const style = window.getComputedStyle(el)
  if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity || "1") <= 0) {
    return false
  }

  // Never attach a second mic to a field that already has an explicit VoiceInputButton
  if (hasManualVoiceButton(el)) return false

  return true
}

function shouldNormalizeNumbers(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.dataset.voiceNormalizeNumbers === "true") return true
  const descriptor = `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""}`
  return NUMERIC_NORMALIZE_RE.test(descriptor)
}

interface TrackedField {
  key: number
  el: HTMLInputElement | HTMLTextAreaElement
  host: HTMLElement
  top: number
  left: number
  label: string
  normalizeNumbers: boolean
}

/**
 * Wraps Health Hub pages ONLY so every eligible text input, search box, and textarea
 * automatically gets an unobtrusive <VoiceInputButton /> anchored inside its own field wrapper
 * (never floating in viewport coordinates and never overlapping modals or collapsed cards).
 */
export function HealthVoiceScope({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [tracked, setTracked] = useState<TrackedField[]>([])
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    setVoiceEnabled(getVoiceInputEnabled())
    const sync = () => setVoiceEnabled(getVoiceInputEnabled())
    window.addEventListener("slh-voice-settings-changed", sync)
    window.addEventListener("storage", sync)
    return () => {
      window.removeEventListener("slh-voice-settings-changed", sync)
      window.removeEventListener("storage", sync)
    }
  }, [])

  useEffect(() => {
    if (!mounted || !voiceEnabled) {
      setTracked([])
      return
    }
    const root = containerRef.current
    if (!root) return

    let rafId: number | null = null

    const scan = () => {
      rafId = null
      if (!root.isConnected) {
        setTracked([])
        return
      }

      const seen = new Set<Element>()
      const candidates = root.querySelectorAll("input, textarea")
      const next: TrackedField[] = []

      candidates.forEach((node) => {
        if (seen.has(node)) return
        if (!isEligibleHealthField(node)) return
        const host = node.parentElement
        if (!host || !host.isConnected) return

        // Ensure host wrapper establishes positioning context so the mic moves with the field
        const hostPos = window.getComputedStyle(host).position
        if (hostPos === "static") {
          host.style.position = "relative"
          host.dataset.voicePos = "true"
        }

        // Reserve right padding so typed text never gets covered by the mic button
        if (!node.dataset.voicePadded) {
          const curPr = parseFloat(window.getComputedStyle(node).paddingRight || "0") || 0
          if (curPr < 32) {
            node.style.paddingRight = "2.25rem"
          }
          node.dataset.voicePadded = "true"
        }

        const isTextarea = node instanceof HTMLTextAreaElement
        const elWidth = node.offsetWidth
        const elHeight = node.offsetHeight
        if (elWidth < 90 || elHeight < 20) return

        const top = isTextarea ? node.offsetTop + 6 : node.offsetTop + Math.max(0, (elHeight - 24) / 2)
        const left = node.offsetLeft + elWidth - 30

        seen.add(node)
        next.push({
          key: getStableElementKey(node),
          el: node,
          host,
          top,
          left,
          label: node.getAttribute("aria-label") || node.placeholder || node.name || "text field",
          normalizeNumbers: shouldNormalizeNumbers(node),
        })
      })

      setTracked((prev) => {
        if (
          prev.length === next.length &&
          prev.every(
            (p, i) =>
              p.key === next[i].key &&
              p.host === next[i].host &&
              Math.abs(p.top - next[i].top) < 1 &&
              Math.abs(p.left - next[i].left) < 1
          )
        ) {
          return prev
        }
        return next
      })
    }

    const scheduleScan = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(scan)
    }

    scheduleScan()

    const observer = new MutationObserver(scheduleScan)
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "disabled", "readonly", "hidden", "aria-hidden", "type"],
    })

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(scheduleScan)
      resizeObserver.observe(root)
    }

    window.addEventListener("resize", scheduleScan, { passive: true })

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      observer.disconnect()
      resizeObserver?.disconnect()
      window.removeEventListener("resize", scheduleScan)
      setTracked([])
    }
  }, [mounted, voiceEnabled])

  return (
    <div ref={containerRef} data-health-voice-scope="true" className="contents">
      {children}
      {mounted &&
        voiceEnabled &&
        tracked.map((item) =>
          item.host.isConnected && item.el.isConnected
            ? createPortal(
                <div
                  key={item.key}
                  data-voice-scope-slot="true"
                  className="pointer-events-auto absolute z-10"
                  style={{ top: `${item.top}px`, left: `${item.left}px` }}
                >
                  <VoiceInputButton
                    targetElement={item.el}
                    fieldLabel={item.label}
                    normalizeNumbersAndUnits={item.normalizeNumbers}
                    size="sm"
                  />
                </div>,
                item.host
              )
            : null
        )}
    </div>
  )
}
