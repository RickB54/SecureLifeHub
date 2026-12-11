export interface StickySourceContext {
  source_app: string
  source_screen: string | null
  source_route: string
  source_record_id: string | null
}

const HEALTH_TAB_LABELS: Record<string, string> = {
  dashboard: "Overview",
  overview: "Overview",
  "check-in": "Check-in",
  checkin: "Check-in",
  issues: "Health Issues",
  conditions: "Condition Explorer",
  vitals: "Vitals",
  labs: "Lab Results",
  meds: "Medications",
  ai: "Dr. AI",
  doctors: "Doctors",
  facilities: "Facilities",
  records: "Medical History",
  correspondence: "Correspondence",
}

const SS_TAB_LABELS: Record<string, string> = {
  today: "Today",
  overview: "Today",
  benefits: "My Benefits",
  "my-benefits": "My Benefits",
  "deposit-log": "Deposit Log",
  deposits: "Deposit Log",
  medicare: "Medicare",
  paperwork: "Paperwork",
  documents: "Paperwork",
  contacts: "Contacts & Links",
  correspondence: "Correspondence Log",
  links: "Websites & Links",
  tools: "Tools",
  help: "Help",
}

const VISIT_HUB_SECTION_LABELS: Record<string, string> = {
  "next-appt": "Next Appt",
  snapshot: "Snapshot",
  issues: "Health Issues",
  questions: "Questions",
  notes: "My Notes",
  letters: "Letters from Doctors",
  referrals: "Referrals",
  summary: "Visit Summary",
  appointments: "Appointments",
}

/**
 * Resolves the current browser URL into a structured source context for Sticky Notes.
 * Never guesses a sub-app's internal tab/screen if that tab is not present in the URL.
 */
export function resolveStickySourceContext(
  pathnameInput?: string,
  searchInput?: string
): StickySourceContext {
  const pathname =
    pathnameInput !== undefined
      ? pathnameInput
      : typeof window !== "undefined"
      ? window.location.pathname
      : "/"
  const search =
    searchInput !== undefined
      ? searchInput
      : typeof window !== "undefined"
      ? window.location.search
      : ""

  const sp = new URLSearchParams(search)
  const route = `${pathname}${search}` || "/"
  const recordId =
    sp.get("recordId") ||
    sp.get("itemId") ||
    sp.get("docId") ||
    sp.get("id") ||
    null

  // Standalone Next.js routes
  if (pathname === "/calendar" || pathname.startsWith("/calendar/")) {
    return {
      source_app: "Calendar",
      source_screen: null,
      source_route: route,
      source_record_id: recordId,
    }
  }
  if (pathname === "/doctor-visit-hub" || pathname.startsWith("/doctor-visit-hub/")) {
    const sec = (sp.get("section") || sp.get("tab") || "").toLowerCase()
    return {
      source_app: "Doctor Visit Hub",
      source_screen: sec ? VISIT_HUB_SECTION_LABELS[sec] || sec : null,
      source_route: route,
      source_record_id: recordId,
    }
  }

  // Main SPA shell (/?page=...)
  const page = (sp.get("page") || "dashboard").trim()
  const tab = (sp.get("tab") || "").trim().toLowerCase()
  const sstab = (sp.get("sstab") || "").trim().toLowerCase()

  switch (page) {
    case "dashboard":
      return { source_app: "Dashboard", source_screen: null, source_route: route, source_record_id: recordId }
    case "calendar":
      return { source_app: "Calendar", source_screen: null, source_route: route, source_record_id: recordId }
    case "contacts":
      return { source_app: "Contacts", source_screen: null, source_route: route, source_record_id: recordId }
    case "todo":
      return { source_app: "ToDo", source_screen: null, source_route: route, source_record_id: recordId }

    // Vault & merged Vault sub-pages
    case "passwords":
    case "all":
    case "all-items":
      return { source_app: "Vault", source_screen: null, source_route: route, source_record_id: recordId }
    case "security-audit":
      return { source_app: "Vault", source_screen: "Security Audit", source_route: route, source_record_id: recordId }
    case "favorites":
      return { source_app: "Vault", source_screen: "Favorites", source_route: route, source_record_id: recordId }
    case "trash":
    case "deleted":
      return { source_app: "Vault", source_screen: "Trash", source_route: route, source_record_id: recordId }
    case "generate-password":
      return { source_app: "Vault", source_screen: "Password Generator", source_route: route, source_record_id: recordId }
    case "type-logins":
      return { source_app: "Vault", source_screen: "Logins", source_route: route, source_record_id: recordId }
    case "type-addresses":
      return { source_app: "Vault", source_screen: "Addresses", source_route: route, source_record_id: recordId }
    case "type-bank-accounts":
      return { source_app: "Vault", source_screen: "Bank Accounts", source_route: route, source_record_id: recordId }
    case "type-drivers-licenses":
      return { source_app: "Vault", source_screen: "Driver's Licenses", source_route: route, source_record_id: recordId }
    case "type-passports":
      return { source_app: "Vault", source_screen: "Passports", source_route: route, source_record_id: recordId }
    case "type-identity-cards":
      return { source_app: "Vault", source_screen: "Identity Cards", source_route: route, source_record_id: recordId }
    case "type-ssh-keys":
      return { source_app: "Vault", source_screen: "SSH Keys", source_route: route, source_record_id: recordId }
    case "type-databases":
      return { source_app: "Vault", source_screen: "Databases", source_route: route, source_record_id: recordId }
    case "type-servers":
      return { source_app: "Vault", source_screen: "Servers", source_route: route, source_record_id: recordId }
    case "type-software-licenses":
      return { source_app: "Vault", source_screen: "Software Licenses", source_route: route, source_record_id: recordId }

    // Financial Cards
    case "financial-cards":
    case "type-payment-cards":
      return { source_app: "Financial Cards", source_screen: null, source_route: route, source_record_id: recordId }

    // Budget Manager & merged sub-pages
    case "type-budget":
      return { source_app: "Budget Manager", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-bills":
      return { source_app: "Budget Manager", source_screen: "Smart Bills", source_route: route, source_record_id: recordId }
    case "type-assets":
      return { source_app: "Budget Manager", source_screen: "Asset Ledger", source_route: route, source_record_id: recordId }

    // Health Hub & sub-pages
    case "type-health-records":
      return {
        source_app: "Health Hub",
        source_screen: tab ? HEALTH_TAB_LABELS[tab] || tab : null,
        source_route: route,
        source_record_id: recordId,
      }
    case "type-health-issues":
      return { source_app: "Health Hub", source_screen: "Health Issues", source_route: route, source_record_id: recordId }
    case "type-condition-explorer":
      return { source_app: "Health Hub", source_screen: "Condition Explorer", source_route: route, source_record_id: recordId }
    case "type-vitals":
      return { source_app: "Health Hub", source_screen: "Vitals", source_route: route, source_record_id: recordId }
    case "type-lab-results":
      return { source_app: "Health Hub", source_screen: "Lab Results", source_route: route, source_record_id: recordId }
    case "type-medications":
      return { source_app: "Health Hub", source_screen: "Medications", source_route: route, source_record_id: recordId }
    case "type-health-ai":
      return { source_app: "Health Hub", source_screen: "Dr. AI", source_route: route, source_record_id: recordId }
    case "type-health-diary":
      return { source_app: "Health Hub", source_screen: "Health Diary", source_route: route, source_record_id: recordId }
    case "type-energy-mood":
      return { source_app: "Health Hub", source_screen: "Energy & Mood", source_route: route, source_record_id: recordId }
    case "type-health-portals":
      return { source_app: "Health Hub", source_screen: "Health Portals", source_route: route, source_record_id: recordId }
    case "type-doctors":
      return { source_app: "Health Hub", source_screen: "Doctors", source_route: route, source_record_id: recordId }
    case "type-medical":
    case "type-health-insurance":
      return { source_app: "Health Hub", source_screen: "Health Insurance", source_route: route, source_record_id: recordId }

    // Doctor Visit Hub (SPA routes)
    case "doctor-visit-hub":
    case "type-doctor-visit-hub":
      return { source_app: "Doctor Visit Hub", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-medical-snapshot":
      return { source_app: "Doctor Visit Hub", source_screen: "Snapshot", source_route: route, source_record_id: recordId }
    case "type-visit-hub-notes":
      return { source_app: "Doctor Visit Hub", source_screen: "My Notes", source_route: route, source_record_id: recordId }
    case "type-visit-hub-letters":
      return { source_app: "Doctor Visit Hub", source_screen: "Letters from Doctors", source_route: route, source_record_id: recordId }
    case "type-visit-hub-referrals":
      return { source_app: "Doctor Visit Hub", source_screen: "Referrals", source_route: route, source_record_id: recordId }
    case "type-visit-hub-questions":
      return { source_app: "Doctor Visit Hub", source_screen: "Questions", source_route: route, source_record_id: recordId }
    case "type-visit-hub-summary":
      return { source_app: "Doctor Visit Hub", source_screen: "Visit Summary", source_route: route, source_record_id: recordId }

    // Social Security & Medicare
    case "type-social-security":
      return {
        source_app: "Social Security & Medicare",
        source_screen: sstab ? SS_TAB_LABELS[sstab] || sstab : null,
        source_route: route,
        source_record_id: recordId,
      }

    // Core Apps & Quick Tools
    case "type-business":
      return { source_app: "Business", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-clients":
      return { source_app: "Business", source_screen: "Clients", source_route: route, source_record_id: recordId }
    case "type-tasks":
      return { source_app: "Task Architect", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-goals":
      return { source_app: "Goals", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-habits":
      return { source_app: "Goals", source_screen: "Habit Stack", source_route: route, source_record_id: recordId }
    case "secure-database":
      return { source_app: "Database", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-gdft":
      return { source_app: "Gym Day Fit Tracker", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-app-dev-journal":
      return { source_app: "App Dev Journal", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-ag-tracker":
      return { source_app: "AG Account Tracker", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-sticky-notes":
      return { source_app: "Sticky Notes", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-secure-notes":
      return { source_app: "Secure Notes", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-subscriptions":
      return { source_app: "Subscriptions", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-digital-life":
    case "type-social":
      return { source_app: "Social", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-social-audit":
      return { source_app: "Social", source_screen: "Social Audit", source_route: route, source_record_id: recordId }
    case "type-diary":
      return { source_app: "Diary", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-media":
      return { source_app: "Media", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-travel":
      return { source_app: "Travel", source_screen: null, source_route: route, source_record_id: recordId }
    case "type-vehicles":
      return { source_app: "Travel", source_screen: "Vehicles", source_route: route, source_record_id: recordId }
    case "type-vehicle-docs":
      return { source_app: "Travel", source_screen: "Vehicle Docs", source_route: route, source_record_id: recordId }
    case "type-maintenance":
      return { source_app: "Travel", source_screen: "Maintenance Logs", source_route: route, source_record_id: recordId }
    case "type-knowledge":
      return { source_app: "Knowledge", source_screen: null, source_route: route, source_record_id: recordId }
    case "personal-info":
    case "type-contacts":
      return { source_app: "Personal Info", source_screen: null, source_route: route, source_record_id: recordId }
    case "secure-file-storage":
      return { source_app: "File Storage", source_screen: null, source_route: route, source_record_id: recordId }
    case "settings":
    case "user-settings":
      return { source_app: "Settings", source_screen: null, source_route: route, source_record_id: recordId }
    default:
      return { source_app: page || "Dashboard", source_screen: null, source_route: route, source_record_id: recordId }
  }
}

export function formatStickySourceLabel(note: {
  source_app?: string | null
  source_screen?: string | null
}): string {
  const app = (note.source_app || "").trim()
  if (!app) return "Unassigned"
  const screen = (note.source_screen || "").trim()
  return screen ? `${app} > ${screen}` : app
}
