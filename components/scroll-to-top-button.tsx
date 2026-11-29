"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowUp } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

const STORAGE_KEY = "slh_show_scroll_to_top"
const SHOW_THRESHOLD_PX = 300

function isScrollableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  const style = window.getComputedStyle(el)
  const overflowY = style.overflowY
  const allowsScroll = overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay"
  return allowsScroll && el.scrollHeight - el.clientHeight > 40
}

function hasFullScreenModalOpen(): boolean {
  if (typeof document === "undefined") return false
  const candidates = document.querySelectorAll<HTMLElement>(
    '[role="dialog"], [aria-modal="true"], .fixed.inset-0'
  )
  for (const el of candidates) {
    if (el.dataset.scrollTopIgnore === "true") continue
    const style = window.getComputedStyle(el)
    if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") {
      continue
    }
    const z = parseInt(style.zIndex || "0", 10)
    // Treat high-z fixed full-viewport backdrops/dialogs as modals
    if (z >= 45 || el.getAttribute("role") === "dialog" || el.getAttribute("aria-modal") === "true") {
      const rect = el.getBoundingClientRect()
      if (rect.width >= window.innerWidth * 0.7 && rect.height >= window.innerHeight * 0.6) {
        return true
      }
    }
  }
  return false
}

export default function ScrollToTopButton() {
  const [enabled, setEnabled] = useState<boolean>(true)
  const [visible, setVisible] = useState<boolean>(false)
  const [shiftForRuler, setShiftForRuler] = useState<boolean>(false)
  const scrollTargetRef = useRef<Window | HTMLElement | null>(null)

  // Read & react to Settings > Appearance preference (default ON)
  useEffect(() => {
    const readPref = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        setEnabled(raw === null ? true : raw === "true")
      } catch {
        setEnabled(true)
      }
    }
    readPref()

    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent)?.detail
      if (typeof detail?.enabled === "boolean") setEnabled(detail.enabled)
      else readPref()
    }
    window.addEventListener("slh-scroll-to-top-pref-changed", onCustom)
    window.addEventListener("storage", readPref)
    return () => {
      window.removeEventListener("slh-scroll-to-top-pref-changed", onCustom)
      window.removeEventListener("storage", readPref)
    }
  }, [])

  // Track both window scroll and inner scroll containers via capture-phase scroll listener
  useEffect(() => {
    if (!enabled) {
      setVisible(false)
      return
    }

    const evaluateVisibility = (activeEl?: Window | HTMLElement | null) => {
      // Respect page-level opt-out (e.g. GDFT, App Dev Journal)
      if (
        document.body?.dataset?.disableGlobalScrollTop === "true" ||
        document.querySelector('[data-disable-scroll-to-top="true"]')
      ) {
        setVisible(false)
        return
      }

      // Never show over full-screen modals
      if (hasFullScreenModalOpen()) {
        setVisible(false)
        return
      }

      // Detect Vault A-Z ruler so we shift left of it
      setShiftForRuler(Boolean(document.querySelector('[data-vault-az-ruler="true"]')))

      const target = activeEl || scrollTargetRef.current
      let scrollTop = window.scrollY || document.documentElement.scrollTop || 0

      if (target && target !== window && target instanceof HTMLElement && document.contains(target)) {
        scrollTop = Math.max(scrollTop, target.scrollTop)
      } else {
        const main = document.getElementById("main-scroll-container")
        if (main) scrollTop = Math.max(scrollTop, main.scrollTop)
      }

      setVisible(scrollTop >= SHOW_THRESHOLD_PX)
    }

    const onScrollCapture = (e: Event) => {
      const target = e.target
      if (target === document || target === window) {
        scrollTargetRef.current = window
        evaluateVisibility(window)
      } else if (target instanceof HTMLElement && isScrollableElement(target)) {
        // Ignore tiny dropdowns/popovers; track main content scroll containers
        const rect = target.getBoundingClientRect()
        if (rect.height >= window.innerHeight * 0.4 && rect.width >= window.innerWidth * 0.4) {
          scrollTargetRef.current = target
          evaluateVisibility(target)
        }
      }
    }

    const onMutation = () => {
      evaluateVisibility()
    }

    window.addEventListener("scroll", onScrollCapture, { capture: true, passive: true })
    const observer = new MutationObserver(onMutation)
    observer.observe(document.body, { childList: true, subtree: false })
    evaluateVisibility()

    return () => {
      window.removeEventListener("scroll", onScrollCapture, { capture: true })
      observer.disconnect()
    }
  }, [enabled])

  if (!enabled || !visible) return null

  const handleScrollToTop = () => {
    const target = scrollTargetRef.current
    if (target && target !== window && target instanceof HTMLElement && document.contains(target)) {
      target.scrollTo({ top: 0, behavior: "smooth" })
    }
    const main = document.getElementById("main-scroll-container")
    if (main && main.scrollTop > 0) {
      main.scrollTo({ top: 0, behavior: "smooth" })
    }
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  return (
    <div
      className="fixed z-40 transition-all duration-200"
      style={{
        bottom: "max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))",
        right: shiftForRuler
          ? "max(3.5rem, calc(env(safe-area-inset-right, 0px) + 3.25rem))"
          : "max(1.25rem, calc(env(safe-area-inset-right, 0px) + 0.75rem))",
      }}
    >
      <HealthTooltip content="Back to top">
        <button
          type="button"
          onClick={handleScrollToTop}
          aria-label="Back to top"
          title="Back to top"
          className="h-11 w-11 rounded-full bg-blue-600/90 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/40 border border-white/15 backdrop-blur-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      </HealthTooltip>
    </div>
  )
}
