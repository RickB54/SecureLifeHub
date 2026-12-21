// Pure TypeScript SLH Menu generator derived from FAVORITABLE_PAGES.
// Zero React/Supabase imports so dev-time completeness tests can run directly in Node.

import { FAVORITABLE_PAGES, type FavoritablePage } from "./favoritable-pages"

export interface SlhMenuItem {
  id: string
  label: string
  href: string
  iconId: string
  keywords: string[]
  favId?: string
  adminOnly?: boolean
  isHelp?: boolean
}

export interface SlhMenuGroup {
  id: string
  label: string
  accent?: string
  items: SlhMenuItem[]
}

function toItem(page: FavoritablePage): SlhMenuItem {
  return {
    id: page.id,
    label: page.label,
    href: page.href,
    iconId: page.iconId,
    keywords: page.keywords,
    favId: page.id,
  }
}

export function buildSlhMenuGroups(opts?: { isAdmin?: boolean }): SlhMenuGroup[] {
  const byId = new Map<string, FavoritablePage>(FAVORITABLE_PAGES.map((p) => [p.id, p]))
  const pick = (ids: string[]): SlhMenuItem[] =>
    ids.map((id) => byId.get(id)).filter((p): p is FavoritablePage => Boolean(p)).map(toItem)

  const usedIds = new Set<string>()
  const take = (ids: string[]): SlhMenuItem[] => {
    const items = pick(ids)
    items.forEach((it) => usedIds.add(it.id))
    return items
  }

  const groups: SlhMenuGroup[] = [
    {
      id: "vault",
      label: "Vault",
      accent: "orange",
      items: take(["passwords", "security-audit", "favorites", "trash", "generate-password"]),
    },
    {
      id: "health",
      label: "Health & Fitness",
      accent: "rose",
      items: take([
        "type-health-records",
        "health:checkin",
        "type-health-issues",
        "type-condition-explorer",
        "health:records",
        "type-vitals",
        "type-lab-results",
        "health:calendar",
        "type-medical-snapshot",
        "type-medications",
        "type-pillbox",
        "type-doctors",
        "health:appointments",
        "health:correspondence",
        "type-visit-hub-referrals",
        "type-visit-hub-letters",
        "type-visit-hub-notes",
        "type-visit-hub-questions",
        "type-visit-hub-summary",
        "type-doctor-visit-hub",
        "type-health-ai",
        "type-health-diary",
        "type-energy-mood",
        "type-health-portals",
        "type-medical",
        "health:archived",
      ]),
    },
    {
      id: "vehicles-transport",
      label: "Vehicles & Transport",
      accent: "sky",
      items: take(["type-vehicles", "type-vehicle-docs", "type-maintenance", "type-travel"]),
    },
    {
      id: "business",
      label: "Business & Projects",
      accent: "indigo",
      items: take(["type-business", "type-clients"]),
    },
    {
      id: "assets",
      label: "Assets & Inventory",
      accent: "cyan",
      items: take(["type-budget", "financial-cards", "type-assets", "type-bills"]),
    },
    {
      id: "media",
      label: "Memories & Media",
      accent: "pink",
      items: take(["type-media"]),
    },
    {
      id: "goals",
      label: "Goals & Planning",
      accent: "teal",
      items: take(["type-goals", "type-tasks", "todo", "type-habits"]),
    },
    {
      id: "social-life",
      label: "Social Life",
      accent: "violet",
      items: take(["contacts", "type-digital-life", "type-social", "type-social-audit", "type-diary", "type-subscriptions"]),
    },
    {
      id: "calendar",
      label: "Calendar",
      accent: "cyan",
      items: take(["calendar"]),
    },
    {
      id: "social-security",
      label: "Social Security",
      accent: "blue",
      items: take(["type-social-security", "ss:medicare", "ss:paperwork", "ss:cola", "ss:payments", "ss:contacts"]),
    },
    {
      id: "database",
      label: "Database",
      accent: "indigo",
      items: take(["secure-database"]),
    },
    {
      id: "app-dev-journal",
      label: "App Dev Journal",
      accent: "violet",
      items: [
        ...take(["type-app-dev-journal"]),
        ...(opts?.isAdmin
          ? [
              {
                id: "admin-page",
                label: "Admin",
                href: "/admin",
                iconId: "settings",
                keywords: ["admin", "users", "egress", "audit", "app access"],
                adminOnly: true,
              },
              {
                id: "slh-app-map",
                label: "SLH App Map (Admin)",
                href: "/?page=type-app-dev-journal&view=slh-apps",
                iconId: "type-app-dev-journal",
                keywords: ["app map", "admin", "architecture", "inventory"],
                adminOnly: true,
              },
            ]
          : []),
      ],
    },
    {
      id: "ag-tracker",
      label: "AG Account Tracker",
      accent: "emerald",
      items: take(["type-ag-tracker"]),
    },
    {
      id: "gdft",
      label: "Gym Day Fit Tracker",
      accent: "rose",
      items: take(["type-gdft"]),
    },
    {
      id: "sticky-notes",
      label: "Sticky Notes",
      accent: "amber",
      items: take(["type-sticky-notes", "type-secure-notes"]),
    },
    {
      id: "home-automation",
      label: "Home Automation",
      accent: "amber",
      items: take(["home-automation"]),
    },
    {
      id: "memories-paintings",
      label: "Memories & Paintings",
      accent: "cyan",
      items: [
        ...(opts?.isAdmin ? take(["memories"]) : []),
        ...take(["paintings"]),
      ],
    },
  ]

  // Safety net: ensure ANY future page added to FAVORITABLE_PAGES is never silently dropped
  const remaining = FAVORITABLE_PAGES.filter((p) => !usedIds.has(p.id)).map(toItem)
  if (remaining.length > 0) {
    groups.push({ id: "more", label: "More Apps", accent: "slate", items: remaining })
  }

  groups.push({
    id: "system",
    label: "Settings & Help",
    accent: "slate",
    items: [
      {
        id: "settings",
        label: "Settings",
        href: "/?page=settings",
        iconId: "settings",
        keywords: ["settings", "preferences", "appearance", "security"],
      },
      {
        id: "help",
        label: "Help & Manual",
        href: "#help",
        iconId: "help",
        keywords: ["help", "manual", "guide", "docs"],
        isHelp: true,
      },
    ],
  })

  return groups
}

/**
 * Dev-time / unit-test assertion helper: returns any FAVORITABLE_PAGES IDs missing from the SLH Menu.
 */
export function findMissingSlhMenuPages(): string[] {
  const menuIds = new Set<string>()
  for (const g of buildSlhMenuGroups({ isAdmin: true })) {
    for (const item of g.items) menuIds.add(item.id)
  }
  return FAVORITABLE_PAGES.map((p) => p.id).filter((id) => !menuIds.has(id))
}
