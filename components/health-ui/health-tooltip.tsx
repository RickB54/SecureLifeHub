"use client"

import * as React from "react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { HelpCircle } from "lucide-react"
import { cn } from "@/lib/utils"

// Global coordinator so only ONE touch tooltip can ever be open at a time
let activeTouchTooltipCloser: (() => void) | null = null

function dismissActiveTouchTooltip() {
  if (activeTouchTooltipCloser) {
    const fn = activeTouchTooltipCloser
    activeTouchTooltipCloser = null
    fn()
  }
}

export interface HealthTooltipProps {
  content: React.ReactNode
  children: React.ReactElement
  side?: "top" | "right" | "bottom" | "left"
  align?: "start" | "center" | "end"
  ariaLabel?: string
  className?: string
  delayDuration?: number
}

/**
 * Shared accessible Tooltip for all Health Hub icon buttons and controls.
 * Works on desktop hover, keyboard focus, AND mobile long-press (touch hold ~450ms) without blocking normal taps.
 * On touch devices, auto-dismisses after ~2.5s and closes immediately on outside touch, scroll, Escape, or navigation.
 */
export function HealthTooltip({
  content,
  children,
  side = "top",
  align = "center",
  ariaLabel,
  className,
  delayDuration = 200,
}: HealthTooltipProps) {
  const [touchOpen, setTouchOpen] = React.useState(false)
  const [tooltipsEnabled, setTooltipsEnabled] = React.useState(true)
  const holdTimerRef = React.useRef<number | null>(null)
  const dismissTimerRef = React.useRef<number | null>(null)
  const triggerElRef = React.useRef<HTMLElement | null>(null)

  React.useEffect(() => {
    const sync = () => {
      try {
        setTooltipsEnabled(localStorage.getItem("slh_show_helper_tooltips_v1") !== "false")
      } catch {}
    }
    sync()
    window.addEventListener("slh-health-settings-changed", sync)
    return () => window.removeEventListener("slh-health-settings-changed", sync)
  }, [])

  const clearTimers = React.useCallback(() => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current)
      dismissTimerRef.current = null
    }
  }, [])

  const closeTouchTooltip = React.useCallback(() => {
    clearTimers()
    setTouchOpen(false)
  }, [clearTimers])

  // Cleanup on unmount (e.g., modal close or route/tab change)
  React.useEffect(() => {
    return () => {
      clearTimers()
      if (activeTouchTooltipCloser === closeTouchTooltip) {
        activeTouchTooltipCloser = null
      }
    }
  }, [clearTimers, closeTouchTooltip])

  // Global dismissal listeners ONLY while this touch tooltip is open
  React.useEffect(() => {
    if (!touchOpen) return

    const onOutsideTouch = (e: Event) => {
      const target = e.target as Node | null
      if (triggerElRef.current && target && triggerElRef.current.contains(target)) return
      closeTouchTooltip()
    }
    const onScroll = () => closeTouchTooltip()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTouchTooltip()
    }
    const onNav = () => closeTouchTooltip()

    window.addEventListener("touchstart", onOutsideTouch, { capture: true, passive: true })
    window.addEventListener("pointerdown", onOutsideTouch, { capture: true, passive: true })
    window.addEventListener("scroll", onScroll, { capture: true, passive: true })
    window.addEventListener("keydown", onKeyDown, { capture: true })
    window.addEventListener("popstate", onNav)
    window.addEventListener("hashchange", onNav)

    return () => {
      window.removeEventListener("touchstart", onOutsideTouch, { capture: true })
      window.removeEventListener("pointerdown", onOutsideTouch, { capture: true })
      window.removeEventListener("scroll", onScroll, { capture: true })
      window.removeEventListener("keydown", onKeyDown, { capture: true })
      window.removeEventListener("popstate", onNav)
      window.removeEventListener("hashchange", onNav)
    }
  }, [touchOpen, closeTouchTooltip])

  if (!content || !tooltipsEnabled) return children

  const derivedLabel =
    ariaLabel || (typeof content === "string" ? content : undefined)

  const childProps = (children as React.ReactElement<any>).props || {}
  const enhancedChild = React.cloneElement(children as React.ReactElement<any>, {
    ...(derivedLabel && !childProps["aria-label"] ? { "aria-label": derivedLabel } : {}),
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      triggerElRef.current = e.currentTarget
      childProps.onTouchStart?.(e)
      // If another tooltip is open, close it immediately
      if (activeTouchTooltipCloser && activeTouchTooltipCloser !== closeTouchTooltip) {
        dismissActiveTouchTooltip()
      }
      if (touchOpen) {
        closeTouchTooltip()
        return
      }
      clearTimers()
      holdTimerRef.current = window.setTimeout(() => {
        dismissActiveTouchTooltip()
        activeTouchTooltipCloser = closeTouchTooltip
        setTouchOpen(true)
        dismissTimerRef.current = window.setTimeout(() => {
          closeTouchTooltip()
          if (activeTouchTooltipCloser === closeTouchTooltip) {
            activeTouchTooltipCloser = null
          }
        }, 2500)
      }, 450)
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      childProps.onTouchEnd?.(e)
      if (holdTimerRef.current) {
        window.clearTimeout(holdTimerRef.current)
        holdTimerRef.current = null
      }
    },
    onTouchCancel: (e: React.TouchEvent<HTMLElement>) => {
      childProps.onTouchCancel?.(e)
      clearTimers()
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      childProps.onTouchMove?.(e)
      if (holdTimerRef.current) {
        window.clearTimeout(holdTimerRef.current)
        holdTimerRef.current = null
      }
    },
  })

  return (
    <TooltipPrimitive.Provider delayDuration={delayDuration}>
      <TooltipPrimitive.Root
        open={touchOpen ? true : undefined}
        onOpenChange={(next) => {
          if (!next) {
            closeTouchTooltip()
            if (activeTouchTooltipCloser === closeTouchTooltip) {
              activeTouchTooltipCloser = null
            }
          }
        }}
      >
        <TooltipPrimitive.Trigger asChild>
          {enhancedChild}
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            align={align}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              "z-[100100] max-w-[min(260px,calc(100vw-16px))] rounded-lg border border-white/15 bg-[#16161c] px-2.5 py-1.5 text-xs font-medium leading-snug text-gray-100 shadow-xl animate-in fade-in-0 zoom-in-95 pointer-events-none",
              className
            )}
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

export interface FieldHelpPopoverProps {
  title: string
  content: React.ReactNode
  side?: "top" | "right" | "bottom" | "left"
  className?: string
}

/**
 * Touch-friendly "?" help icon beside complex fields.
 * Shows a hover tooltip on desktop mouse AND opens a short popover when tapped on touch/mobile devices.
 */
export function FieldHelpPopover({
  title,
  content,
  side = "top",
  className,
}: FieldHelpPopoverProps) {
  const [open, setOpen] = React.useState(false)

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <HealthTooltip content={typeof content === "string" ? content : `Help: ${title}`} side={side}>
        <PopoverPrimitive.Trigger asChild>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setOpen((prev) => !prev)
            }}
            aria-label={`Help: ${title}`}
            className={cn(
              "inline-flex h-4 w-4 items-center justify-center rounded-full text-gray-400 hover:text-purple-300 hover:bg-white/10 focus:outline-none focus:ring-1 focus:ring-purple-500 transition-colors cursor-pointer shrink-0 align-middle",
              className
            )}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </PopoverPrimitive.Trigger>
      </HealthTooltip>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side={side}
          align="center"
          sideOffset={6}
          collisionPadding={8}
          onClick={(e) => e.stopPropagation()}
          className="z-[100110] w-72 max-w-[calc(100vw-16px)] rounded-xl border border-white/15 bg-[#181820] p-3 text-xs text-gray-200 shadow-2xl outline-none animate-in fade-in-0 zoom-in-95 space-y-1"
        >
          <div className="font-bold text-white text-xs">{title}</div>
          <div className="text-gray-300 leading-relaxed">{content}</div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
