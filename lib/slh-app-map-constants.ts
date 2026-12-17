// Single constants file for SLH App Map naming, statuses, and safety hints.
// Pure TypeScript (no React/Supabase imports).

export const SLH_APP_MAP_PREFIX = "SLH-"
export const SLH_APP_MAP_SEPARATOR = " › "

export const SLH_APP_MAP_DEFAULT_STATUSES = [
  "Planned",
  "In progress",
  "Stable",
  "Needs work",
  "Retired",
] as const

export const SLH_APP_MAP_SECRET_HINT = "Do not store keys, passwords or tokens here."

export const SLH_APP_MAP_PREFS_STORAGE_KEY = "slh_app_map_ui_prefs_v1"
