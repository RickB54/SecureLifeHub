/**
 * Single source of truth for Vault UI colors (dark theme only).
 *
 * Style contract:
 * - Muted 15% tinted backgrounds (`bg-*-500/15`)
 * - 1px borders at ~30% opacity (`border-*-500/30`)
 * - No glow effects
 * - WCAG AA contrast text (`text-*-200` / `text-*-300` on dark slate)
 */

export type VaultColorMode = "letter" | "category" | "accent"

export const VAULT_COLOR_MODE_STORAGE_KEY = "slh_vault_color_mode"

export interface VaultColorToken {
  id: string
  bg: string
  border: string
  text: string
  /** Solid muted active pill for A-Z ruler active letter */
  rulerActiveBg: string
  rulerActiveText: string
  /** Sticky heading accent border + text */
  headingBg: string
  headingBorder: string
  headingText: string
  /** Icon tint */
  iconText: string
}

export const VAULT_PALETTE: Record<string, VaultColorToken> = {
  cyan: {
    id: "cyan",
    bg: "bg-cyan-500/15",
    border: "border-cyan-500/30",
    text: "text-cyan-200",
    rulerActiveBg: "bg-cyan-500/30 border border-cyan-400/50",
    rulerActiveText: "text-cyan-100",
    headingBg: "bg-cyan-500/15",
    headingBorder: "border-cyan-500/30",
    headingText: "text-cyan-200",
    iconText: "text-cyan-300",
  },
  sky: {
    id: "sky",
    bg: "bg-sky-500/15",
    border: "border-sky-500/30",
    text: "text-sky-200",
    rulerActiveBg: "bg-sky-500/30 border border-sky-400/50",
    rulerActiveText: "text-sky-100",
    headingBg: "bg-sky-500/15",
    headingBorder: "border-sky-500/30",
    headingText: "text-sky-200",
    iconText: "text-sky-300",
  },
  indigo: {
    id: "indigo",
    bg: "bg-indigo-500/15",
    border: "border-indigo-500/30",
    text: "text-indigo-200",
    rulerActiveBg: "bg-indigo-500/30 border border-indigo-400/50",
    rulerActiveText: "text-indigo-100",
    headingBg: "bg-indigo-500/15",
    headingBorder: "border-indigo-500/30",
    headingText: "text-indigo-200",
    iconText: "text-indigo-300",
  },
  violet: {
    id: "violet",
    bg: "bg-violet-500/15",
    border: "border-violet-500/30",
    text: "text-violet-200",
    rulerActiveBg: "bg-violet-500/30 border border-violet-400/50",
    rulerActiveText: "text-violet-100",
    headingBg: "bg-violet-500/15",
    headingBorder: "border-violet-500/30",
    headingText: "text-violet-200",
    iconText: "text-violet-300",
  },
  pink: {
    id: "pink",
    bg: "bg-pink-500/15",
    border: "border-pink-500/30",
    text: "text-pink-200",
    rulerActiveBg: "bg-pink-500/30 border border-pink-400/50",
    rulerActiveText: "text-pink-100",
    headingBg: "bg-pink-500/15",
    headingBorder: "border-pink-500/30",
    headingText: "text-pink-200",
    iconText: "text-pink-300",
  },
  emerald: {
    id: "emerald",
    bg: "bg-emerald-500/15",
    border: "border-emerald-500/30",
    text: "text-emerald-200",
    rulerActiveBg: "bg-emerald-500/30 border border-emerald-400/50",
    rulerActiveText: "text-emerald-100",
    headingBg: "bg-emerald-500/15",
    headingBorder: "border-emerald-500/30",
    headingText: "text-emerald-200",
    iconText: "text-emerald-300",
  },
  teal: {
    id: "teal",
    bg: "bg-teal-500/15",
    border: "border-teal-500/30",
    text: "text-teal-200",
    rulerActiveBg: "bg-teal-500/30 border border-teal-400/50",
    rulerActiveText: "text-teal-100",
    headingBg: "bg-teal-500/15",
    headingBorder: "border-teal-500/30",
    headingText: "text-teal-200",
    iconText: "text-teal-300",
  },
  slate: {
    id: "slate",
    bg: "bg-slate-500/15",
    border: "border-slate-400/30",
    text: "text-slate-200",
    rulerActiveBg: "bg-slate-500/30 border border-slate-400/50",
    rulerActiveText: "text-slate-100",
    headingBg: "bg-slate-500/15",
    headingBorder: "border-slate-400/30",
    headingText: "text-slate-200",
    iconText: "text-slate-300",
  },
}

const CATEGORY_COLOR_MAP: Record<string, keyof typeof VAULT_PALETTE> = {
  logins: "cyan",
  finance: "emerald",
  shopping: "violet",
  social: "pink",
  work: "sky",
  health: "teal",
  travel: "indigo",
  utilities: "cyan",
}

const LEGACY_GOLD_VALUES = new Set([
  "amber",
  "yellow",
  "gold",
  "#f59e0b",
  "#eab308",
  "#fbbf24",
  "#d97706",
  "#ca8a04",
  "#facc15",
  "text-amber-400",
  "text-yellow-400",
  "text-yellow-500",
])

export function getFirstLetterBucket(title?: string): string {
  const ch = (title || "").trim().charAt(0).toUpperCase()
  return ch >= "A" && ch <= "Z" ? ch : "#"
}

/**
 * By-letter groups:
 * A-C cyan, D-F sky, G-I indigo, J-L violet, M-O pink, P-S emerald, T-Z teal, # slate
 */
export function getColorTokenForLetter(letter?: string): VaultColorToken {
  const ch = (letter || "#").trim().charAt(0).toUpperCase()
  if (ch >= "A" && ch <= "C") return VAULT_PALETTE.cyan
  if (ch >= "D" && ch <= "F") return VAULT_PALETTE.sky
  if (ch >= "G" && ch <= "I") return VAULT_PALETTE.indigo
  if (ch >= "J" && ch <= "L") return VAULT_PALETTE.violet
  if (ch >= "M" && ch <= "O") return VAULT_PALETTE.pink
  if (ch >= "P" && ch <= "S") return VAULT_PALETTE.emerald
  if (ch >= "T" && ch <= "Z") return VAULT_PALETTE.teal
  return VAULT_PALETTE.slate
}

export function getColorTokenForCategory(category?: string): VaultColorToken {
  const key = (category || "").trim().toLowerCase()
  const mapped = CATEGORY_COLOR_MAP[key]
  return mapped ? VAULT_PALETTE[mapped] : VAULT_PALETTE.slate
}

export function getVaultRecordColorToken(
  mode: VaultColorMode,
  title?: string,
  category?: string
): VaultColorToken {
  if (mode === "accent") return VAULT_PALETTE.cyan
  if (mode === "category") return getColorTokenForCategory(category)
  return getColorTokenForLetter(getFirstLetterBucket(title))
}

export function getVaultLetterHeadingToken(mode: VaultColorMode, letter: string): VaultColorToken {
  if (mode === "accent") return VAULT_PALETTE.cyan
  if (mode === "category") return VAULT_PALETTE.cyan
  return getColorTokenForLetter(letter)
}

/**
 * Folder color resolution:
 * - Defaults to cyan (replacing the old gold/yellow default)
 * - If a folder has a custom color set, keeps it visually — unless it is the old
 *   gold/yellow default, which migrates visually to cyan (stored data untouched).
 */
export function getFolderVisualStyle(folder?: any): {
  token: VaultColorToken
  customHex?: string
} {
  const raw = String(folder?.color || folder?.item_metadata?.color || "").trim()
  if (!raw || LEGACY_GOLD_VALUES.has(raw.toLowerCase())) {
    return { token: VAULT_PALETTE.cyan }
  }
  const lower = raw.toLowerCase()
  if (VAULT_PALETTE[lower]) {
    return { token: VAULT_PALETTE[lower] }
  }
  if (/^#[0-9a-f]{3,8}$/i.test(raw)) {
    return { token: VAULT_PALETTE.cyan, customHex: raw }
  }
  return { token: VAULT_PALETTE.cyan }
}

export function readSavedVaultColorMode(): VaultColorMode {
  if (typeof window === "undefined") return "letter"
  try {
    const v = window.localStorage.getItem(VAULT_COLOR_MODE_STORAGE_KEY)
    if (v === "letter" || v === "category" || v === "accent") return v
  } catch {
    // ignore storage errors
  }
  return "letter"
}

export function saveVaultColorMode(mode: VaultColorMode) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(VAULT_COLOR_MODE_STORAGE_KEY, mode)
  } catch {
    // ignore storage errors
  }
}
