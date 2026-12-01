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

function isEligibleHealthField(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false
  if (el.disabled || el.readOnly) return false
  if (el.dataset.voiceExclude === "true" || el.dataset.voiceAttached === "true") return false
  if (el.closest('[data-voice-exclude="true"]')) return false
  // Never attach inside PIN screens
  if (el.closest('[data-pin-screen="true"]')) return false

  if (el instanceof HTMLInputElement) {
    const t = (el.type || "text").toLowerCase()
    if (EXCLUDED_INPUT_TYPES.has(t)) return false
  }

  const descriptor = `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""}`
  if (SENSITIVE_OR_EXCLUDED_FIELD_RE.test(descriptor)) return false

  const rect = el.getBoundingClientRect()
  if (rect.width < 90 || rect.height < 20) return false
  const style = window.getComputedStyle(el)
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false

  return true
}

function shouldNormalizeNumbers(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.dataset.voiceNormalizeNumbers === "true") return true
  const descriptor = `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""}`
  return NUMERIC_NORMALIZE_RE.test(descriptor)
}

interface TrackedField {
  el: HTMLInputElement | HTMLTextAreaElement
  top: number
  left: number
  isTextarea: boolean
  label: string
  normalizeNumbers: boolean
}

/**
 * Wraps Health Hub pages ONLY so every eligible text input, search box, and textarea
 * automatically gets an unobtrusive <VoiceInputButton /> inside its right edge without
 * shifting layout or duplicating dictation code. Excluded outside the Health Hub.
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
      // If a modal dialog is open inside the scope, only attach mics to fields inside the topmost modal
      const openModals = Array.from(root.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], .fixed.inset-0')).filter((m) => {
        if (m.dataset.scrollContainer === "true") return false
        const st = window.getComputedStyle(m)
        return st.display !== "none" && st.visibility !== "hidden" && st.pointerEvents !== "none"
      })
      const activeScopeRoot = openModals.length > 0 ? openModals[openModals.length - 1] : root
      const candidates = activeScopeRoot.querySelectorAll("input, textarea")
      const next: TrackedField[] = []
      const vh = window.innerHeight
      const vw = window.innerWidth

      candidates.forEach((node) => {
        if (!isEligibleHealthField(node)) return
        const rect = node.getBoundingClientRect()
        // Only render overlays for fields currently visible in the viewport
        if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) return

        // Reserve right padding so typed text never gets covered by the mic button
        if (!node.dataset.voicePadded) {
          const curPr = parseFloat(window.getComputedStyle(node).paddingRight || "0") || 0
          if (curPr < 32) {
            node.style.paddingRight = "2.25rem"
          }
          node.dataset.voicePadded = "true"
        }

        const isTextarea = node instanceof HTMLTextAreaElement
        const top = isTextarea ? rect.top + 6 : rect.top + (rect.height - 24) / 2
        const left = rect.right - 30

        next.push({
          el: node,
          top,
          left,
          isTextarea,
          label: node.getAttribute("aria-label") || node.placeholder || node.name || "text field",
          normalizeNumbers: shouldNormalizeNumbers(node),
        })
      })

      setTracked(next)
    }

    const scheduleScan = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(scan)
    }

    scheduleScan()

    const observer = new MutationObserver(scheduleScan)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "disabled", "type"] })

    window.addEventListener("scroll", scheduleScan, { capture: true, passive: true })
    window.addEventListener("resize", scheduleScan, { passive: true })

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      observer.disconnect()
      window.removeEventListener("scroll", scheduleScan, { capture: true })
      window.removeEventListener("resize", scheduleScan)
    }
  }, [mounted, voiceEnabled])

  return (
    <div ref={containerRef} data-health-voice-scope="true" className="contents">
      {children}
      {mounted &&
        voiceEnabled &&
        tracked.length > 0 &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[100090]" aria-hidden={false}>
            {tracked.map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                className="pointer-events-auto fixed"
                style={{ top: `${item.top}px`, left: `${item.left}px` }}
              >
                <VoiceInputButton
                  targetElement={item.el}
                  fieldLabel={item.label}
                  normalizeNumbersAndUnits={item.normalizeNumbers}
                  size="sm"
                />
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  )
}
