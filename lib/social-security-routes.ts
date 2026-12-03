"use client"

import type { SSCategoryId, SSPageId } from "./social-security-types"

export interface SSRouteEntry {
  id: SSPageId
  label: string
  categoryId: SSCategoryId
  href: string
  tooltip: string
  keywords: string[]
  lockedVisible?: boolean
}

export const SS_CATEGORY_DEFS: Array<{ id: SSCategoryId; label: string }> = [
  { id: "today", label: "Today" },
  { id: "my-benefits", label: "My Benefits" },
  { id: "medicare", label: "Medicare" },
  { id: "paperwork", label: "Paperwork" },
  { id: "contacts-links", label: "Contacts & Links" },
  { id: "help", label: "Help" },
  { id: "tools", label: "Tools" },
]

/**
 * Single canonical route map for all Social Security app pages.
 * Used by the slide-out menu, desktop 2-row category bar, mobile chip bar,
 * Search pages, Dashboard cards, quick buttons, Help "Open in the app" buttons, and Settings.
 */
export const SS_ROUTE_MAP: SSRouteEntry[] = [
  // Today
  {
    id: "dashboard",
    label: "Dashboard",
    categoryId: "today",
    href: "/?page=type-social-security&sstab=dashboard",
    tooltip: "Deadlines, alerts, latest benefit change, COLA, and Medicare decision overview",
    keywords: ["dashboard", "home", "today", "overview", "deadlines"],
    lockedVisible: true,
  },

  // My Benefits
  {
    id: "benefit-summary",
    label: "Benefit Summary",
    categoryId: "my-benefits",
    href: "/?page=type-social-security&sstab=benefit-summary",
    tooltip: "Profile, claiming status, monthly benefit, SSA statement estimates, and yearly records",
    keywords: ["benefit", "summary", "profile", "dob", "estimate", "62", "67", "70", "1099", "earnings"],
  },
  {
    id: "change-ledger",
    label: "Change Ledger",
    categoryId: "my-benefits",
    href: "/?page=type-social-security&sstab=change-ledger",
    tooltip: "Track every benefit payment change, chart gross/net over time, and run the check-change checker",
    keywords: ["ledger", "changes", "check changed", "gross", "net", "deduction", "overpayment", "chart"],
  },
  {
    id: "cola-tracker",
    label: "COLA Tracker",
    categoryId: "my-benefits",
    href: "/?page=type-social-security&sstab=cola-tracker",
    tooltip: "Verified annual COLA percentages and expected-vs-notice helper",
    keywords: ["cola", "cost of living", "increase", "2026", "2027", "october"],
  },
  {
    id: "deposit-log",
    label: "Deposit Log",
    categoryId: "my-benefits",
    href: "/?page=type-social-security&sstab=deposit-log",
    tooltip: "Monthly deposit log with automatic payment-change detection and missing-payment checklist",
    keywords: ["deposit", "payment", "bank", "missing payment", "check"],
  },
  {
    id: "key-figures",
    label: "Key Figures",
    categoryId: "my-benefits",
    href: "/?page=type-social-security&sstab=key-figures",
    tooltip: "Editable, source-dated reference figures (COLA, Part B, FRA, taxable base, earnings test)",
    keywords: ["figures", "numbers", "part b", "fra", "taxable", "earnings test", "irmaa"],
  },

  // Medicare
  {
    id: "medicare-decision",
    label: "Medicare Decision File",
    categoryId: "medicare",
    href: "/?page=type-social-security&sstab=medicare-decision",
    tooltip: "Record declining Medicare, 65th-birthday timeline, card return log, CMS-1763, and wife's employer coverage",
    keywords: ["medicare", "decline", "part b", "card", "cms-1763", "timeline", "sep", "wife", "employer"],
  },

  // Paperwork
  {
    id: "forms",
    label: "Forms & Applications",
    categoryId: "paperwork",
    href: "/?page=type-social-security&sstab=forms",
    tooltip: "Track SSA & CMS forms, CMS-1763 worksheet & calculator, file attachments, and data import/export",
    keywords: ["forms", "cms-1763", "cms-40b", "cms-l564", "ssa-561", "worksheet", "applications"],
  },
  {
    id: "notices",
    label: "Notices & Deadlines",
    categoryId: "paperwork",
    href: "/?page=type-social-security&sstab=notices",
    tooltip: "Log SSA notices, compute 65-day appeal deadlines, and review overpayment checklists",
    keywords: ["notices", "deadlines", "appeal", "overpayment", "reconsideration", "letter"],
  },
  {
    id: "documents",
    label: "Documents",
    categoryId: "paperwork",
    href: "/?page=type-social-security&sstab=documents",
    tooltip: "Store scans/PDFs of notices, award letters, Medicare card/receipts, and SSA-1099s (tap to preview)",
    keywords: ["documents", "scans", "pdf", "files", "1099", "receipt", "upload"],
  },

  // Contacts & Links
  {
    id: "correspondence",
    label: "Correspondence Log",
    categoryId: "contacts-links",
    href: "/?page=type-social-security&sstab=correspondence",
    tooltip: "Log calls, mail, faxes, and follow-ups with SSA, Medicare/CMS, SHINE, HR, and IRS",
    keywords: ["correspondence", "calls", "mail", "fax", "follow-up", "log", "threads"],
  },
  {
    id: "contacts",
    label: "Contacts",
    categoryId: "contacts-links",
    href: "/?page=type-social-security&sstab=contacts",
    tooltip: "Verified SSA, SHINE/MassOptions, MassHealth, local SSA office, and HR contacts",
    keywords: ["contacts", "phone", "ssa", "shine", "massoptions", "masshealth", "hr"],
  },
  {
    id: "links",
    label: "Websites & Links",
    categoryId: "contacts-links",
    href: "/?page=type-social-security&sstab=links",
    tooltip: "Verified official SSA, Medicare, CMS, IRS, and Massachusetts links (no passwords stored here)",
    keywords: ["websites", "links", "ssa.gov", "medicare.gov", "cms.gov", "mass.gov", "shine"],
  },

  // Help
  {
    id: "help-center",
    label: "Help Center",
    categoryId: "help",
    href: "/?page=type-social-security&sstab=help-center",
    tooltip: "Verified plain-language glossary, 20 walkthroughs, and What Happened chooser",
    keywords: ["help", "guide", "glossary", "walkthrough", "what happened", "overpayment", "appeal"],
  },
  {
    id: "info-cards",
    label: "Info Cards",
    categoryId: "help",
    href: "/?page=type-social-security&sstab=info-cards",
    tooltip: "Quick-reference cards for your Medicare timeline, declining Part B, SHINE, and birth-year rules",
    keywords: ["info cards", "quick reference", "shine", "timeline", "part b", "1962"],
  },

  // Tools
  {
    id: "tasks",
    label: "Tasks & Checklists",
    categoryId: "tools",
    href: "/?page=type-social-security&sstab=tasks",
    tooltip: "Reusable checklists and due dates with in-app reminder badges",
    keywords: ["tasks", "checklists", "todo", "reminders", "due"],
  },
  {
    id: "notes",
    label: "Notes",
    categoryId: "tools",
    href: "/?page=type-social-security&sstab=notes",
    tooltip: "Free-form notes for SSA planning, calls, and reminders",
    keywords: ["notes", "scratchpad", "memo"],
  },
  {
    id: "settings",
    label: "Settings",
    categoryId: "tools",
    href: "/?page=type-social-security&sstab=settings",
    tooltip: "Customize pages, navigation, dashboard sections, reminders, PIN lock, and exit behavior",
    keywords: ["settings", "preferences", "display", "pin", "exit", "startup"],
    lockedVisible: true,
  },
]

export const VALID_SS_PAGE_IDS = new Set<string>(SS_ROUTE_MAP.map((r) => r.id))

export function normalizeSSPageId(raw?: string | null): SSPageId {
  if (raw && VALID_SS_PAGE_IDS.has(raw)) return raw as SSPageId
  return "dashboard"
}

export function getSSRouteEntry(id: SSPageId): SSRouteEntry {
  return SS_ROUTE_MAP.find((r) => r.id === id) || SS_ROUTE_MAP[0]
}
