// Single source of truth for all favoritable apps and sub-pages across SecureLifeHub.
// Pure TypeScript (no React or Supabase imports) so unit tests can import directly in Node.

export interface FavoritablePage {
  id: string
  label: string
  parentId: string | null
  parentLabel: string | null
  tooltip: string
  href: string
  iconId: string
  keywords: string[]
}

export interface ResolvedFavoriteItem {
  id: string
  label: string
  parentId: string | null
  parentLabel: string | null
  tooltip: string
  href: string | null
  iconId: string
  isSubPage: boolean
  isUnavailable: boolean
}

function app(
  id: string,
  label: string,
  href: string,
  keywords: string[] = [],
  iconId: string = id
): FavoritablePage {
  return {
    id,
    label,
    parentId: null,
    parentLabel: null,
    tooltip: label,
    href,
    iconId,
    keywords: [label.toLowerCase(), id.toLowerCase(), ...keywords],
  }
}

function sub(
  id: string,
  label: string,
  parentId: string,
  parentLabel: string,
  href: string,
  iconId: string,
  keywords: string[] = []
): FavoritablePage {
  return {
    id,
    label,
    parentId,
    parentLabel,
    tooltip: `${parentLabel} > ${label}`,
    href,
    iconId,
    keywords: [label.toLowerCase(), parentLabel.toLowerCase(), id.toLowerCase(), ...keywords],
  }
}

/**
 * Complete registry-derived catalog of every app AND sub-page that can be favorited.
 */
export const FAVORITABLE_PAGES: FavoritablePage[] = [
  // --- VAULT ---
  app("passwords", "Vault", "/?page=passwords", ["passwords", "logins", "secrets"]),
  sub("security-audit", "Security Audit", "passwords", "Vault", "/?page=security-audit", "security-audit", ["reused", "weak", "breach"]),
  sub("generate-password", "Generate Password", "passwords", "Vault", "/?page=generate-password", "generate-password", ["generator", "random"]),
  sub("favorites", "Starred Logins", "passwords", "Vault", "/?page=favorites", "favorites", ["vault favorites"]),
  sub("trash", "Deleted Vault Items", "passwords", "Vault", "/?page=trash", "trash", ["trash"]),

  // --- HEALTH ---
  app("type-health-records", "Health", "/?page=type-health-records&tab=dashboard", ["health hub", "overview"]),
  sub("type-medications", "Meds", "type-health-records", "Health", "/?page=type-health-records&tab=meds", "type-medications", ["medications", "rx", "prescriptions"]),
  sub("type-pillbox", "Pill Box", "type-health-records", "Health", "/?page=type-health-records&tab=pillbox&door=today", "type-pillbox", ["pillbox", "weekly", "organizer", "fill guide"]),
  sub("health:appointments", "Appointments", "type-health-records", "Health", "/?page=type-health-records&tab=appointments", "calendar", ["visits", "schedule"]),
  sub("type-vitals", "Vitals", "type-health-records", "Health", "/?page=type-health-records&tab=vitals", "type-vitals", ["bp", "blood pressure", "weight"]),
  sub("type-lab-results", "Lab Results", "type-health-records", "Health", "/?page=type-health-records&tab=labs", "type-lab-results", ["labs", "bloodwork"]),
  sub("type-health-issues", "Health Issues", "type-health-records", "Health", "/?page=type-health-records&tab=issues", "type-health-issues", ["symptoms", "cases"]),
  sub("type-condition-explorer", "Conditions", "type-health-records", "Health", "/?page=type-health-records&tab=conditions", "type-condition-explorer", ["condition explorer", "diagnosis"]),
  sub("health:correspondence", "Correspondence", "type-health-records", "Health", "/?page=type-health-records&tab=correspondence", "type-visit-hub-letters", ["calls", "follow-ups", "messages"]),
  sub("type-visit-hub-referrals", "Referrals", "type-health-records", "Health", "/?page=type-health-records&tab=referrals", "type-visit-hub-referrals", ["specialists"]),
  sub("type-visit-hub-letters", "Letters", "type-health-records", "Health", "/?page=type-health-records&tab=letters", "type-visit-hub-letters", ["letters from doctors"]),
  sub("type-visit-hub-notes", "My Notes", "type-health-records", "Health", "/?page=type-health-records&tab=notes", "type-visit-hub-notes", ["health notes", "visit notes"]),
  sub("type-visit-hub-questions", "Questions", "type-health-records", "Health", "/?page=type-health-records&tab=questions", "type-visit-hub-questions", ["ask doctor"]),
  sub("type-visit-hub-summary", "Visit Summary", "type-health-records", "Health", "/?page=type-health-records&tab=summary", "type-visit-hub-summary", ["after visit"]),
  sub("type-doctor-visit-hub", "Doctor Visit Hub", "type-health-records", "Health", "/doctor-visit-hub?view=visit_mode", "type-health-records", ["visit mode", "at the doctor"]),
  sub("type-medical-snapshot", "Medical Snapshot", "type-health-records", "Health", "/?page=type-health-records&tab=snapshot", "type-medical-snapshot", ["profile", "emergency"]),
  sub("type-doctors", "My Doctors", "type-health-records", "Health", "/?page=type-health-records&tab=doctors", "type-doctors", ["providers", "facilities"]),
  sub("type-health-ai", "Dr. AI", "type-health-records", "Health", "/?page=type-health-records&tab=ai", "type-health-ai", ["assistant"]),
  sub("health:records", "Medical History", "type-health-records", "Health", "/?page=type-health-records&tab=records", "type-health-records", ["history", "documents"]),
  sub("health:calendar", "Health Timeline", "type-health-records", "Health", "/?page=type-health-records&tab=calendar", "calendar", ["timeline"]),
  sub("health:checkin", "Check-in", "type-health-records", "Health", "/?page=type-health-records&tab=checkin", "type-health-records", ["daily"]),
  sub("type-health-diary", "Health Diary", "type-health-records", "Health", "/?page=type-health-diary", "type-health-diary", ["diary"]),
  sub("type-energy-mood", "Energy & Mood", "type-health-records", "Health", "/?page=type-energy-mood", "type-energy-mood", ["fatigue", "mood"]),
  sub("type-health-portals", "Health Portals", "type-health-records", "Health", "/?page=type-health-portals", "type-health-portals", ["mychart"]),
  sub("type-medical", "Health Insurance", "type-health-records", "Health", "/?page=type-medical", "type-medical", ["insurance"]),
  sub("health:archived", "Archived Health Items", "type-health-records", "Health", "/?page=type-health-records&tab=archived", "type-health-records", ["archive"]),

  // --- SOCIAL SECURITY ---
  app("type-social-security", "Social Security & Medicare", "/?page=type-social-security", ["ssa", "medicare", "benefits"]),
  sub("ss:medicare", "Medicare", "type-social-security", "Social Security", "/?page=type-social-security&ssTab=medicare", "type-social-security", ["part a", "part b", "part d"]),
  sub("ss:paperwork", "Paperwork", "type-social-security", "Social Security", "/?page=type-social-security&ssTab=documents", "type-social-security", ["documents", "uploads"]),
  sub("ss:cola", "COLA Tracker", "type-social-security", "Social Security", "/?page=type-social-security&ssTab=cola", "type-social-security", ["cost of living"]),
  sub("ss:payments", "Deposit Log", "type-social-security", "Social Security", "/?page=type-social-security&ssTab=payments", "type-social-security", ["payments", "deposits"]),
  sub("ss:contacts", "SSA Contacts", "type-social-security", "Social Security", "/?page=type-social-security&ssTab=contacts", "type-social-security", ["office", "fax"]),

  // --- BUDGET & ASSETS ---
  app("type-budget", "Budget Manager", "/?page=type-budget", ["budget", "finances", "assets"]),
  sub("type-bills", "Smart Bill Tracker", "type-budget", "Assets", "/?page=type-bills", "type-bills", ["bills", "due"]),
  sub("type-assets", "Asset Ledger", "type-budget", "Assets", "/?page=type-assets", "type-assets", ["inventory", "property"]),

  // --- GOALS & PLANNING ---
  app("type-goals", "Goals", "/?page=type-goals", ["planning", "milestones"]),
  sub("type-tasks", "Task Architect", "type-goals", "Goals", "/?page=type-tasks", "type-tasks", ["tasks"]),
  sub("type-habits", "Habit Stack Builder", "type-goals", "Goals", "/?page=type-habits", "type-habits", ["habits", "routines"]),

  // --- BUSINESS ---
  app("type-business", "Business", "/?page=type-business", ["projects", "work"]),
  sub("type-clients", "Clients", "type-business", "Business", "/?page=type-clients", "type-clients", ["customers", "crm"]),

  // --- TRAVEL ---
  app("type-travel", "Travel", "/?page=type-travel", ["trips", "flights", "itinerary"]),

  // --- AUTO ---
  app("type-vehicles", "Auto", "/?page=type-vehicles", ["vehicles", "cars", "auto", "family vehicle records"]),
  sub("type-vehicle-docs", "Registration & Docs", "type-vehicles", "Auto", "/?page=type-vehicle-docs", "type-vehicle-docs", ["registration", "auto", "insurance"]),
  sub("type-maintenance", "Maintenance Logs", "type-vehicles", "Auto", "/?page=type-maintenance", "type-maintenance", ["service", "oil", "auto"]),

  // --- STICKY NOTES ---
  app("type-sticky-notes", "Sticky Notes", "/?page=type-sticky-notes", ["notes", "stickies"]),
  sub("type-secure-notes", "Secure Notes", "type-sticky-notes", "Sticky Notes", "/?page=type-secure-notes", "type-secure-notes", ["encrypted notes"]),

  // --- OTHER CORE APPS & QUICK TOOLS ---
  app("calendar", "Calendar", "/calendar", ["events", "schedule", "google calendar"]),
  app("secure-database", "Database", "/?page=secure-database", ["tables", "records"]),
  app("type-gdft", "Gym Day Fit Tracker", "/?page=type-gdft", ["workouts", "exercise", "gym"]),
  app("type-app-dev-journal", "App Dev Journal", "/?page=type-app-dev-journal", ["dev", "projects"]),
  app("type-ag-tracker", "AG Account Tracker", "/?page=type-ag-tracker", ["agents", "google accounts", "quota"]),
  app("financial-cards", "Financial Cards", "/?page=financial-cards", ["credit cards", "debit", "payment"]),
  app("type-subscriptions", "Subscriptions", "/?page=type-subscriptions", ["paid services", "renewals"]),
  app("type-digital-life", "Social", "/?page=type-digital-life", ["online presence", "accounts"]),
  sub("type-social", "Social Media", "type-digital-life", "Social", "/?page=type-social", "type-social", ["profiles"]),
  sub("type-social-audit", "Social Security Audit", "type-digital-life", "Social", "/?page=type-social-audit", "type-social-audit", ["audit"]),
  app("type-diary", "Diary", "/?page=type-diary", ["journal"]),
  app("type-media", "Media", "/?page=type-media", ["photos", "videos"]),
  app("contacts", "Contacts", "/?page=contacts", ["address book", "phone"]),
  app("todo", "ToDo", "/?page=todo", ["tasks", "checklist"]),
  app("home-automation", "Home Automation", "/?page=home-automation", ["smart devices", "scenes", "maintenance", "lights", "fan"]),
  app("memories", "Memories", "/memories", ["videos", "photos", "google drive", "albums", "slideshow", "family"]),
  app("paintings", "Paintings", "/paintings", ["art", "gallery", "youtube", "painting", "slideshow", "showcase"]),
]

const PAGE_BY_ID = new Map<string, FavoritablePage>(FAVORITABLE_PAGES.map((p) => [p.id, p]))

// Common legacy aliases that map cleanly to canonical favoritable IDs
const LEGACY_FAVORITE_ID_ALIASES: Record<string, string> = {
  "type-payment-cards": "financial-cards",
  "health:meds": "type-medications",
  "health:pillbox": "type-pillbox",
  "pillbox": "type-pillbox",
  "health:vitals": "type-vitals",
  "health:labs": "type-lab-results",
  "health:issues": "type-health-issues",
  "health:conditions": "type-condition-explorer",
  "health:doctors": "type-doctors",
  "health:ai": "type-health-ai",
  "health:referrals": "type-visit-hub-referrals",
  "health:letters": "type-visit-hub-letters",
  "health:notes": "type-visit-hub-notes",
  "health:questions": "type-visit-hub-questions",
  "health:summary": "type-visit-hub-summary",
  "health:snapshot": "type-medical-snapshot",
  "doctor-visit-hub": "type-doctor-visit-hub",
}

export function normalizeFavoriteId(rawId: string): string {
  const trimmed = String(rawId || "").trim()
  if (!trimmed) return ""
  return LEGACY_FAVORITE_ID_ALIASES[trimmed] || trimmed
}

export function getFavoritablePageById(id: string): FavoritablePage | null {
  const norm = normalizeFavoriteId(id)
  return PAGE_BY_ID.get(norm) || null
}

export function getSubPagesForParent(parentId: string): FavoritablePage[] {
  const norm = normalizeFavoriteId(parentId)
  if (!norm) return []
  return FAVORITABLE_PAGES.filter((p) => p.parentId === norm)
}

export function resolveFavoriteItem(id: string): ResolvedFavoriteItem {
  const norm = normalizeFavoriteId(id)
  const found = PAGE_BY_ID.get(norm)
  if (found) {
    return {
      id: found.id,
      label: found.label,
      parentId: found.parentId,
      parentLabel: found.parentLabel,
      tooltip: found.tooltip,
      href: found.href,
      iconId: found.iconId,
      isSubPage: Boolean(found.parentId),
      isUnavailable: false,
    }
  }
  return {
    id: norm || id,
    label: "Unavailable",
    parentId: null,
    parentLabel: null,
    tooltip: `Unavailable page (${id}) — click remove`,
    href: null,
    iconId: "dashboard",
    isSubPage: false,
    isUnavailable: true,
  }
}

export interface FavoritableGroup {
  groupId: string
  groupLabel: string
  parentId: string | null
  items: FavoritablePage[]
}

export function getGroupedFavoritablePages(): FavoritableGroup[] {
  const groups = new Map<string, FavoritableGroup>()
  for (const page of FAVORITABLE_PAGES) {
    const gId = page.parentId || page.id
    const parentPage = page.parentId ? PAGE_BY_ID.get(page.parentId) : page
    const gLabel = page.parentLabel || parentPage?.label || page.label
    let g = groups.get(gId)
    if (!g) {
      g = { groupId: gId, groupLabel: gLabel, parentId: page.parentId ? page.parentId : page.id, items: [] }
      groups.set(gId, g)
    }
    g.items.push(page)
  }
  return Array.from(groups.values())
}

/**
 * Merges existing dashboard settings favorites with legacy Quick Access pins
 * without losing any entry, normalizing known aliases and preserving order.
 */
export function migrateFavoritesList(
  dashboardFavorites?: string[] | null,
  legacyPinnedShortcuts?: string[] | null
): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  const pushAll = (arr?: string[] | null) => {
    if (!Array.isArray(arr)) return
    for (const raw of arr) {
      if (typeof raw !== "string") continue
      const norm = normalizeFavoriteId(raw)
      if (!norm || seen.has(norm)) continue
      seen.add(norm)
      result.push(norm)
    }
  }
  pushAll(dashboardFavorites)
  pushAll(legacyPinnedShortcuts)
  return result
}

/**
 * Maps the currently active route/page + query parameters to its canonical favoritable ID
 * so the page header Star button stars the exact sub-page being viewed.
 */
export function resolveCurrentPageFavoriteId(
  activePage: string,
  tabParam?: string | null,
  ssTabParam?: string | null
): string | null {
  if (!activePage || activePage === "dashboard" || activePage === "settings") return null
  if (activePage === "type-health-records") {
    const t = String(tabParam || "").toLowerCase().trim()
    if (!t || t === "dashboard" || t === "overview") return "type-health-records"
    const map: Record<string, string> = {
      meds: "type-medications",
      medications: "type-medications",
      pillbox: "type-pillbox",
      "pill-box": "type-pillbox",
      appointments: "health:appointments",
      vitals: "type-vitals",
      labs: "type-lab-results",
      issues: "type-health-issues",
      conditions: "type-condition-explorer",
      correspondence: "health:correspondence",
      referrals: "type-visit-hub-referrals",
      letters: "type-visit-hub-letters",
      notes: "type-visit-hub-notes",
      questions: "type-visit-hub-questions",
      summary: "type-visit-hub-summary",
      snapshot: "type-medical-snapshot",
      doctors: "type-doctors",
      ai: "type-health-ai",
      records: "health:records",
      calendar: "health:calendar",
      checkin: "health:checkin",
      archived: "health:archived",
    }
    return map[t] || "type-health-records"
  }
  if (activePage === "type-social-security") {
    const st = String(ssTabParam || "").toLowerCase().trim()
    if (st === "medicare") return "ss:medicare"
    if (st === "documents" || st === "paperwork") return "ss:paperwork"
    if (st === "cola") return "ss:cola"
    if (st === "payments") return "ss:payments"
    if (st === "contacts") return "ss:contacts"
    return "type-social-security"
  }
  const norm = normalizeFavoriteId(activePage)
  return PAGE_BY_ID.has(norm) ? norm : null
}
