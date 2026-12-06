"use client"

import { useEffect, useRef, useState, type RefObject } from "react"
import { ArrowUp } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

const STORAGE_KEY = "slh_show_scroll_to_top"
const SHOW_THRESHOLD_PX = 300

const registeredContainers = new Set<HTMLElement>()

/**
 * Optional hook for any full-screen page to explicitly register its scroll container.
 * Pages can also simply add `data-scroll-container="true"` to their scrollable element.
 */
export function useRegisterScrollContainer(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    registeredContainers.add(el)
    return () => {
      registeredContainers.delete(el)
    }
  }, [ref])
}

function isScrollableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  const style = window.getComputedStyle(el)
  const overflowY = style.overflowY
  const allowsScroll = overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay"
  return allowsScroll && el.scrollHeight - el.clientHeight > 40
}

/**
 * Only treat true dialogs (role="dialog" or aria-modal="true") as modals.
 * Never treat full-screen pages with .fixed.inset-0 as modals.
 */
function hasModalDialogOpen(): boolean {
  if (typeof document === "undefined") return false
  const candidates = document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]')
  for (const el of candidates) {
    if (el.dataset.scrollTopIgnore === "true") continue
    const style = window.getComputedStyle(el)
    if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") {
      continue
    }
    const rect = el.getBoundingClientRect()
    if (rect.width >= window.innerWidth * 0.5 && rect.height >= window.innerHeight * 0.4) {
      return true
    }
  }
  return false
}

function findActiveScrollContainer(preferred?: Window | HTMLElement | null): {
  el: Window | HTMLElement
  scrollTop: number
} {
  let bestEl: Window | HTMLElement = window
  let bestTop = window.scrollY || document.documentElement.scrollTop || 0

  const checkEl = (el: HTMLElement | null | undefined) => {
    if (!el || !document.contains(el)) return
    if (el.scrollTop > bestTop) {
      bestTop = el.scrollTop
      bestEl = el
    }
  }

  if (preferred && preferred !== window && preferred instanceof HTMLElement) {
    checkEl(preferred)
  }

  registeredContainers.forEach((el) => checkEl(el))

  document.querySelectorAll<HTMLElement>('[data-scroll-container="true"]').forEach((el) => checkEl(el))

  checkEl(document.getElementById("health-hub-scroll-pane"))
  checkEl(document.getElementById("main-scroll-container"))

  return { el: bestEl, scrollTop: bestTop }
}

export default function ScrollToTopButton() {
  const [enabled, setEnabled] = useState<boolean>(true)
  const [visible, setVisible] = useState<boolean>(false)
  const [shiftLeft, setShiftLeft] = useState<boolean>(false)
  const [shiftUp, setShiftUp] = useState<boolean>(false)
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

  // Track window, #main-scroll-container, [data-scroll-container], registered containers, and any large scrollable element
  useEffect(() => {
    if (!enabled) {
      setVisible(false)
      return
    }

    const evaluateVisibility = (activeEl?: Window | HTMLElement | null) => {
      // Respect explicit opt-out ONLY for pages that already have their own button (GDFT, App Dev Journal)
      if (
        document.body?.dataset?.disableGlobalScrollTop === "true" ||
        document.querySelector('[data-disable-scroll-to-top="true"]')
      ) {
        setVisible(false)
        return
      }

      if (hasModalDialogOpen()) {
        setVisible(false)
        return
      }

      // Shift left for Vault A-Z ruler, shift up for other bottom-right floating action buttons
      setShiftLeft(Boolean(document.querySelector('[data-vault-az-ruler="true"]')))
      setShiftUp(Boolean(document.querySelector('[data-floating-fab="true"]')))

      const { el, scrollTop } = findActiveScrollContainer(activeEl || scrollTargetRef.current)
      if (scrollTop > 0) scrollTargetRef.current = el
      setVisible(scrollTop >= SHOW_THRESHOLD_PX)
    }

    const onScrollCapture = (e: Event) => {
      const target = e.target
      if (target === document || target === window) {
        scrollTargetRef.current = window
        evaluateVisibility(window)
      } else if (target instanceof HTMLElement && isScrollableElement(target)) {
        const isRegistered =
          target.dataset.scrollContainer === "true" ||
          target.id === "main-scroll-container" ||
          registeredContainers.has(target)
        const rect = target.getBoundingClientRect()
        const isLargeContainer = rect.height >= window.innerHeight * 0.35 && rect.width >= window.innerWidth * 0.35
        if (isRegistered || isLargeContainer) {
          scrollTargetRef.current = target
          evaluateVisibility(target)
        }
      }
    }

    const onMutation = () => {
      evaluateVisibility()
    }

    window.addEventListener("scroll", onScrollCapture, { capture: true, passive: true })
    document.addEventListener("scroll", onScrollCapture, { capture: true, passive: true })
    const observer = new MutationObserver(onMutation)
    observer.observe(document.body, { childList: true, subtree: false })
    evaluateVisibility()

    return () => {
      window.removeEventListener("scroll", onScrollCapture, { capture: true })
      document.removeEventListener("scroll", onScrollCapture, { capture: true })
      observer.disconnect()
    }
  }, [enabled])

  if (!enabled || !visible) return null

  const handleScrollToTop = () => {
    const scrollEl = (el: HTMLElement | null | undefined) => {
      if (!el || !document.contains(el) || el.scrollTop <= 0) return
      try {
        el.scrollTo({ top: 0, behavior: "smooth" })
      } catch {
        el.scrollTop = 0
      }
    }

    const target = scrollTargetRef.current
    if (target && target !== window && target instanceof HTMLElement) {
      scrollEl(target)
    }
    registeredContainers.forEach((el) => scrollEl(el))
    document.querySelectorAll<HTMLElement>('[data-scroll-container="true"]').forEach((el) => scrollEl(el))
    scrollEl(document.getElementById("health-hub-scroll-pane"))
    scrollEl(document.getElementById("main-scroll-container"))

    // Fallback: also scroll any large visible overflow container that is currently scrolled down
    document.querySelectorAll<HTMLElement>(".overflow-y-auto, .overflow-auto").forEach((el) => {
      if (el.scrollTop > 0 && isScrollableElement(el)) {
        const rect = el.getBoundingClientRect()
        if (rect.height >= window.innerHeight * 0.35 && rect.width >= window.innerWidth * 0.35) {
          scrollEl(el)
        }
      }
    })

    if (window.scrollY > 0 || (document.scrollingElement && document.scrollingElement.scrollTop > 0)) {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  return (
    <div
      className="fixed z-[100045] transition-all duration-200 print:hidden"
      style={{
        bottom: shiftUp
          ? "max(5rem, calc(env(safe-area-inset-bottom, 0px) + 4.5rem))"
          : "max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))",
        right: shiftLeft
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
