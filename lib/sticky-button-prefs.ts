export type StickyButtonCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right"
export type StickyButtonDevice = "desktop" | "mobile"

export interface StickyButtonDevicePrefs {
  visible: boolean
  corner: StickyButtonCorner
  /** User's explicitly dragged coordinates (viewport left/top in px). Null means use corner preset. */
  customPos: { x: number; y: number } | null
}

export interface StickyButtonPrefs {
  desktop: StickyButtonDevicePrefs
  mobile: StickyButtonDevicePrefs
}

export const STICKY_BTN_PREFS_EVENT = "slh-sticky-btn-prefs-changed"
export const STICKY_BTN_SIZE = 44
export const STICKY_BTN_MARGIN = 12
const MIN_CLEARANCE = 14

export function getStickyButtonDevice(width?: number): StickyButtonDevice {
  const w = width ?? (typeof window !== "undefined" ? window.innerWidth : 1024)
  return w < 768 ? "mobile" : "desktop"
}

export function defaultDevicePrefs(): StickyButtonDevicePrefs {
  return {
    visible: true,
    corner: "bottom-right",
    customPos: null,
  }
}

export function defaultStickyButtonPrefs(): StickyButtonPrefs {
  return {
    desktop: defaultDevicePrefs(),
    mobile: defaultDevicePrefs(),
  }
}

function storageKey(userId: string): string {
  return `u:${userId}:slh_sticky_btn_prefs_v1`
}

const VALID_CORNERS: StickyButtonCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"]

function sanitizeDevicePrefs(raw: any): StickyButtonDevicePrefs {
  const def = defaultDevicePrefs()
  if (!raw || typeof raw !== "object") return def
  const visible = raw.visible !== false
  const corner: StickyButtonCorner = VALID_CORNERS.includes(raw.corner) ? raw.corner : def.corner
  let customPos: { x: number; y: number } | null = null
  if (
    raw.customPos &&
    typeof raw.customPos.x === "number" &&
    typeof raw.customPos.y === "number" &&
    Number.isFinite(raw.customPos.x) &&
    Number.isFinite(raw.customPos.y)
  ) {
    customPos = { x: Math.round(raw.customPos.x), y: Math.round(raw.customPos.y) }
  }
  return { visible, corner, customPos }
}

export function loadStickyButtonPrefs(userId?: string | null): StickyButtonPrefs {
  if (typeof window === "undefined" || !userId) return defaultStickyButtonPrefs()
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return defaultStickyButtonPrefs()
    const parsed = JSON.parse(raw)
    return {
      desktop: sanitizeDevicePrefs(parsed?.desktop),
      mobile: sanitizeDevicePrefs(parsed?.mobile),
    }
  } catch {
    return defaultStickyButtonPrefs()
  }
}

export function saveStickyButtonPrefs(userId: string, next: StickyButtonPrefs): StickyButtonPrefs {
  const clean: StickyButtonPrefs = {
    desktop: sanitizeDevicePrefs(next.desktop),
    mobile: sanitizeDevicePrefs(next.mobile),
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(clean))
      window.dispatchEvent(new CustomEvent(STICKY_BTN_PREFS_EVENT, { detail: { userId, prefs: clean } }))
    } catch {}
  }
  return clean
}

export interface RectBox {
  left: number
  top: number
  right: number
  bottom: number
}

function rectsOverlap(a: RectBox, b: RectBox, pad = 8): boolean {
  return !(
    a.right + pad <= b.left ||
    a.left - pad >= b.right ||
    a.bottom + pad <= b.top ||
    a.top - pad >= b.bottom
  )
}

function clampToViewport(x: number, y: number, vw: number, vh: number, size: number): { x: number; y: number } {
  const minX = STICKY_BTN_MARGIN
  const maxX = Math.max(minX, vw - size - STICKY_BTN_MARGIN)
  const minY = STICKY_BTN_MARGIN
  const maxY = Math.max(minY, vh - size - STICKY_BTN_MARGIN)
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, x))),
    y: Math.round(Math.min(maxY, Math.max(minY, y))),
  }
}

/**
 * Collects live obstacle rects (Back-to-Top button + its reserved bottom-right slot,
 * fixed bottom nav bars, right-edge A-Z rulers) so the Notes button NEVER overlaps them.
 * Temporary collision avoidance does NOT overwrite the user's saved preference!
 */
export function collectButtonObstacles(vw: number, vh: number): {
  obstacles: RectBox[]
  bottomBarHeight: number
  rightRulerWidth: number
  topHeaderHeight: number
} {
  const obstacles: RectBox[] = []
  let bottomBarHeight = 0
  let rightRulerWidth = 0
  let topHeaderHeight = 0

  if (typeof document !== "undefined") {
    // 1. Live Back-to-Top button (if currently visible)
    const backToTop = document.querySelector<HTMLElement>('[aria-label="Back to top"]')
    if (backToTop) {
      const r = backToTop.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
      }
    }

    // 2. Right-edge A-Z rulers (e.g. Vault desktop ruler)
    const rulers = document.querySelectorAll<HTMLElement>(
      '[aria-label*="A to Z"], [aria-label*="A–Z"], [data-az-ruler="true"]'
    )
    for (const el of rulers) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 100 && r.right >= vw - 48) {
        rightRulerWidth = Math.max(rightRulerWidth, Math.ceil(vw - r.left))
        obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
      }
    }

    // 3. Fixed bottom nav bars (mobile) & sticky/fixed top headers
    const navEls = document.querySelectorAll<HTMLElement>("nav, footer, header, [data-bottom-nav='true']")
    for (const el of navEls) {
      const st = window.getComputedStyle(el)
      if (st.display === "none" || st.visibility === "hidden") continue
      if (st.position !== "fixed" && st.position !== "sticky") continue
      const r = el.getBoundingClientRect()
      if (r.width < vw * 0.45 || r.height < 36) continue
      if (r.bottom >= vh - 8 && r.height <= 120) {
        bottomBarHeight = Math.max(bottomBarHeight, Math.ceil(vh - r.top))
        obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
      } else if (r.top <= 8 && r.height <= 90) {
        topHeaderHeight = Math.max(topHeaderHeight, Math.ceil(r.bottom))
      }
    }
  }

  // 4. Always reserve ScrollToTopButton's default bottom-right slot (even when currently hidden!)
  // so scrolling down later never makes the up arrow appear underneath the Sticky Notes icon.
  const scrollBtnRight = rightRulerWidth > 0 ? Math.max(56, rightRulerWidth + 12) : 20
  const scrollBtnBottom = bottomBarHeight > 0 ? Math.max(80, bottomBarHeight + 16) : 20
  const scrollSlot: RectBox = {
    left: vw - scrollBtnRight - 44,
    top: vh - scrollBtnBottom - 44,
    right: vw - scrollBtnRight,
    bottom: vh - scrollBtnBottom,
  }
  obstacles.push(scrollSlot)

  return { obstacles, bottomBarHeight, rightRulerWidth, topHeaderHeight }
}

/**
 * Computes the safe on-screen (x, y) for rendering without mutating the user's saved prefs.
 */
export function resolveSafeButtonPosition(
  devicePrefs: StickyButtonDevicePrefs,
  vw: number,
  vh: number,
  size = STICKY_BTN_SIZE
): { x: number; y: number } {
  const { obstacles, bottomBarHeight, rightRulerWidth, topHeaderHeight } = collectButtonObstacles(vw, vh)

  const rightPad = rightRulerWidth > 0 ? Math.max(56, rightRulerWidth + 12) : 16
  const leftPad = 16
  const topPad = topHeaderHeight > 0 ? Math.min(vh - size - 16, topHeaderHeight + 12) : 68
  const bottomPad = bottomBarHeight > 0 ? Math.max(80, bottomBarHeight + 16) : 20

  let x: number
  let y: number

  if (devicePrefs.customPos) {
    x = devicePrefs.customPos.x
    y = devicePrefs.customPos.y
  } else {
    switch (devicePrefs.corner) {
      case "top-left":
        x = leftPad
        y = topPad
        break
      case "top-right":
        x = vw - rightPad - size
        y = topPad
        break
      case "bottom-left":
        x = leftPad
        y = vh - bottomPad - size
        break
      case "bottom-right":
      default:
        // Stacked cleanly ABOVE the Back-to-Top reserved slot (44px button + 14px gap)
        x = vw - rightPad - size
        y = vh - bottomPad - size - 44 - MIN_CLEARANCE
        break
    }
  }

  let clamped = clampToViewport(x, y, vw, vh, size)

  // Snap clear of any overlapping obstacle (Back-to-Top, bottom bar, A-Z ruler)
  for (let pass = 0; pass < 4; pass++) {
    const box: RectBox = {
      left: clamped.x,
      top: clamped.y,
      right: clamped.x + size,
      bottom: clamped.y + size,
    }
    const hit = obstacles.find((obs) => rectsOverlap(box, obs, 8))
    if (!hit) break

    // Try shifting up first, then left, then down, then right — picking the closest clear spot inside viewport
    const candidates = [
      { x: clamped.x, y: hit.top - size - MIN_CLEARANCE },
      { x: hit.left - size - MIN_CLEARANCE, y: clamped.y },
      { x: clamped.x, y: hit.bottom + MIN_CLEARANCE },
      { x: hit.right + MIN_CLEARANCE, y: clamped.y },
    ]
      .map((c) => clampToViewport(c.x, c.y, vw, vh, size))
      .filter((c) => {
        const cb: RectBox = { left: c.x, top: c.y, right: c.x + size, bottom: c.y + size }
        return !obstacles.some((obs) => rectsOverlap(cb, obs, 6))
      })

    if (candidates.length > 0) {
      candidates.sort(
        (a, b) =>
          Math.hypot(a.x - clamped.x, a.y - clamped.y) - Math.hypot(b.x - clamped.x, b.y - clamped.y)
      )
      clamped = candidates[0]
      break
    } else {
      // Fallback: move up by button height + clearance
      clamped = clampToViewport(clamped.x, hit.top - size - MIN_CLEARANCE, vw, vh, size)
    }
  }

  return clamped
}
