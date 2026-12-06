"use client"

import { useEffect, useRef, useState, type RefObject } from "react"
import { ArrowUp } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"

const STORAGE_KEY = "slh_show_scroll_to_top"
const SHOW_THRESHOLD_PX = 300

const registeredContainers = new Set<HTMLElement>()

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

function isLargeScrollableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  const style = window.getComputedStyle(el)
  const overflowY = style.overflowY
  const allowsScroll = overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay"
  if (!allowsScroll) return false
  if (el.scrollHeight <= el.clientHeight + 20) return false
  return el.clientHeight >= window.innerHeight * 0.4
}

function describeElement(el: Window | HTMLElement | null): string {
  if (!el) return "none"
  if (el === window) return "window"
  const htmlEl = el as HTMLElement
  const tag = htmlEl.tagName.toLowerCase()
  const idPart = htmlEl.id ? `#${htmlEl.id}` : ""
  const dataPart = htmlEl.dataset.scrollContainer ? '[data-scroll-container="true"]' : ""
  return `${tag}${idPart}${dataPart}`
}

function getElementScrollTop(el: Window | HTMLElement | null): number {
  if (!el) return 0
  if (el === window) {
    return window.scrollY || document.documentElement.scrollTop || 0
  }
  const htmlEl = el as HTMLElement
  return document.contains(htmlEl) ? htmlEl.scrollTop : 0
}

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

export default function ScrollToTopButton() {
  const [enabled, setEnabled] = useState<boolean>(true)
  const [visible, setVisible] = useState<boolean>(false)
  const [shiftLeft, setShiftLeft] = useState<boolean>(false)
  const [shiftUp, setShiftUp] = useState<boolean>(false)
  const [debugInfo, setDebugInfo] = useState<{
    enabled: boolean
    label: string
    scrollTop: number
    rect: { top: number; left: number; width: number; height: number } | null
  }>({ enabled: false, label: "none", scrollTop: 0, rect: null })

  const activeScrollElRef = useRef<Window | HTMLElement | null>(null)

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

  useEffect(() => {
    if (!enabled) {
      setVisible(false)
      return
    }

    const isDebugMode = () =>
      process.env.NODE_ENV !== "production" &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("debugScroll") === "1"

    const findBestFallbackContainer = (): Window | HTMLElement | null => {
      // 1. Keep current tracked element if still mounted and scrolled
      const cur = activeScrollElRef.current
      if (cur === window && getElementScrollTop(window) > 0) return window
      if (cur && cur !== window && cur instanceof HTMLElement && document.contains(cur) && cur.scrollTop > 0) {
        return cur
      }

      // 2. Scan currently scrolled large containers
      let bestEl: Window | HTMLElement | null = getElementScrollTop(window) > 0 ? window : null
      let bestTop = getElementScrollTop(window)

      const consider = (el: HTMLElement | null | undefined) => {
        if (!el || !document.contains(el)) return
        if (el.scrollTop > bestTop && isLargeScrollableElement(el)) {
          bestTop = el.scrollTop
          bestEl = el
        }
      }

      registeredContainers.forEach((el) => consider(el))
      document.querySelectorAll<HTMLElement>('[data-scroll-container="true"], main, .overflow-y-auto, .overflow-auto').forEach((el) =>
        consider(el)
      )
      return bestEl
    }

    const evaluate = (explicitTarget?: Window | HTMLElement | null) => {
      if (
        document.body?.dataset?.disableGlobalScrollTop === "true" ||
        document.querySelector('[data-disable-scroll-to-top="true"]')
      ) {
        setVisible(false)
        if (isDebugMode()) {
          setDebugInfo({ enabled: true, label: "disabled-by-page", scrollTop: 0, rect: null })
        }
        return
      }

      if (hasModalDialogOpen()) {
        setVisible(false)
        return
      }

      const hasVisibleRuler = Array.from(
        document.querySelectorAll<HTMLElement>('[data-vault-az-ruler="true"]')
      ).some((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      })
      setShiftLeft(hasVisibleRuler)
      setShiftUp(Boolean(document.querySelector('[data-floating-fab="true"]')))

      const target = explicitTarget ?? findBestFallbackContainer()
      if (target) {
        activeScrollElRef.current = target
      }
      const top = getElementScrollTop(target)
      setVisible(top >= SHOW_THRESHOLD_PX)

      if (isDebugMode()) {
        let rect: { top: number; left: number; width: number; height: number } | null = null
        if (target && target !== window && target instanceof HTMLElement && document.contains(target)) {
          const r = target.getBoundingClientRect()
          rect = { top: r.top, left: r.left, width: r.width, height: r.height }
        }
        setDebugInfo({
          enabled: true,
          label: describeElement(target),
          scrollTop: Math.round(top),
          rect,
        })
      } else if (debugInfo.enabled) {
        setDebugInfo({ enabled: false, label: "none", scrollTop: 0, rect: null })
      }
    }

    // Capture-phase scroll listener on document (scroll events do not bubble)
    const onScrollCapture = (e: Event) => {
      const target = e.target
      if (target === document || target === window || target === document.documentElement || target === document.body) {
        activeScrollElRef.current = window
        evaluate(window)
      } else if (target instanceof HTMLElement && isLargeScrollableElement(target)) {
        activeScrollElRef.current = target
        evaluate(target)
      }
    }

    const onRouteOrDomChange = () => {
      // Clear stale detached element ref on route/container unmount
      if (
        activeScrollElRef.current &&
        activeScrollElRef.current !== window &&
        activeScrollElRef.current instanceof HTMLElement &&
        !document.contains(activeScrollElRef.current)
      ) {
        activeScrollElRef.current = null
      }
      evaluate()
    }

    document.addEventListener("scroll", onScrollCapture, { capture: true, passive: true })
    window.addEventListener("popstate", onRouteOrDomChange)
    window.addEventListener("hashchange", onRouteOrDomChange)
    window.addEventListener("resize", onRouteOrDomChange, { passive: true })

    const observer = new MutationObserver(onRouteOrDomChange)
    observer.observe(document.body, { childList: true, subtree: true })

    evaluate()

    return () => {
      document.removeEventListener("scroll", onScrollCapture, { capture: true })
      window.removeEventListener("popstate", onRouteOrDomChange)
      window.removeEventListener("hashchange", onRouteOrDomChange)
      window.removeEventListener("resize", onRouteOrDomChange)
      observer.disconnect()
    }
  }, [enabled])

  const handleScrollToTop = () => {
    const behavior: ScrollBehavior =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? "auto"
        : "smooth"

    const target = activeScrollElRef.current
    if (target === window) {
      window.scrollTo({ top: 0, behavior })
      return
    }
    if (target && target instanceof HTMLElement && document.contains(target) && target.scrollTop > 0) {
      try {
        target.scrollTo({ top: 0, behavior })
      } catch {
        target.scrollTop = 0
      }
      return
    }
    // Fallback if active ref was cleared
    document.querySelectorAll<HTMLElement>('[data-scroll-container="true"], main, .overflow-y-auto, .overflow-auto').forEach((el) => {
      if (el.scrollTop > 0 && isLargeScrollableElement(el)) {
        try {
          el.scrollTo({ top: 0, behavior })
        } catch {
          el.scrollTop = 0
        }
      }
    })
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior })
    }
  }

  return (
    <>
      {/* Dev-only ?debugScroll=1 overlay */}
      {debugInfo.enabled && (
        <>
          {debugInfo.rect && (
            <div
              className="fixed pointer-events-none z-[85] border-2 border-dashed border-cyan-400 bg-cyan-400/5"
              style={{
                top: debugInfo.rect.top,
                left: debugInfo.rect.left,
                width: debugInfo.rect.width,
                height: debugInfo.rect.height,
              }}
            />
          )}
          <div className="fixed bottom-3 left-3 z-[95] px-2.5 py-1 rounded-lg bg-slate-950/95 border border-cyan-400/70 text-[11px] font-mono text-cyan-200 shadow-xl pointer-events-none">
            debugScroll: <strong>{debugInfo.label}</strong> &bull; top={debugInfo.scrollTop}px
          </div>
        </>
      )}

      {enabled && visible && (
        <div
          className="fixed z-[90] transition-all duration-200 print:hidden"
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
      )}
    </>
  )
}
