// Pure SLH App Map domain model, registry catalog, tree builder, idempotent sync diff,
// scan importer, secret-pattern warning detector, and JSON/Markdown exporters.
// Zero React/Supabase imports so unit tests run directly in Node.

export type SlhAppMapKind = "app" | "sub-app" | "dashboard-card"

export interface SlhAppMapRecord {
  id: string
  user_id?: string
  registry_id: string | null
  parent_id: string | null
  kind: SlhAppMapKind
  name: string
  route: string
  icon?: string
  help_section?: string
  status: string
  summary?: string
  features?: string[]
  files?: string[]
  tables?: string[]
  settings_help?: string[]
  known_issues?: string
  todo?: string
  notes?: string
  version?: string
  last_commit?: string | null
  retired: boolean
  sort_order: number
  created_at?: string
  updated_at?: string
  detailLoaded?: boolean
}

export interface SlhAppMapLogEntry {
  id: string
  user_id?: string
  record_id: string
  entry_date: string
  text: string
  commit?: string | null
  created_at?: string
}

export interface SlhRegistryCatalogItem {
  registry_id: string
  parent_registry_id: string | null
  kind: SlhAppMapKind
  appLabel: string
  subLabel?: string
  name: string
  route: string
  icon: string
  help_section: string
  sort_order: number
}

export interface SlhAppMapTreeNode {
  record: SlhAppMapRecord
  children: SlhAppMapTreeNode[]
}

export interface SyncDiffItem {
  registry_id: string
  change: "new" | "renamed" | "retired"
  name: string
  previousName?: string
  existingId?: string
  catalogItem?: SlhRegistryCatalogItem
}

export interface SyncPreviewResult {
  toCreate: SyncDiffItem[]
  toRename: SyncDiffItem[]
  toRetire: SyncDiffItem[]
  unchangedCount: number
}

export interface ScanModulePayload {
  generatedAt?: string
  modules: Record<string, { files?: string[]; tables?: string[] }>
}

const PREFIX = "SLH-"
const SEP = " › "

export function formatSlhAppMapName(appLabel: string, subLabel?: string): string {
  const cleanApp = String(appLabel || "").trim()
  const cleanSub = String(subLabel || "").trim()
  if (!cleanSub) return `${PREFIX}${cleanApp}`
  return `${PREFIX}${cleanApp}${SEP}${cleanSub}`
}

function makeMain(
  registry_id: string,
  appLabel: string,
  kind: "app" | "dashboard-card",
  route: string,
  help_section: string,
  sort_order: number,
  icon: string = registry_id
): SlhRegistryCatalogItem {
  return {
    registry_id,
    parent_registry_id: null,
    kind,
    appLabel,
    name: formatSlhAppMapName(appLabel),
    route,
    icon,
    help_section,
    sort_order,
  }
}

function makeSub(
  registry_id: string,
  parent_registry_id: string,
  appLabel: string,
  subLabel: string,
  route: string,
  help_section: string,
  sort_order: number,
  icon: string = registry_id
): SlhRegistryCatalogItem {
  return {
    registry_id,
    parent_registry_id,
    kind: "sub-app",
    appLabel,
    subLabel,
    name: formatSlhAppMapName(appLabel, subLabel),
    route,
    icon,
    help_section,
    sort_order,
  }
}

/**
 * Authoritative registry + Dashboard Quick Tools + Menu dropdown catalog.
 * Syncs idempotently by `registry_id`.
 */
export function buildSlhRegistryCatalog(): SlhRegistryCatalogItem[] {
  const items: SlhRegistryCatalogItem[] = [
    // --- CORE APPS & EXTERNAL APPS ---
    makeMain("passwords", "Vault", "dashboard-card", "/?page=passwords", "passwords", 10),
    makeSub("financial-cards", "passwords", "Vault", "Financial Cards", "/?page=financial-cards", "finance", 11),
    makeSub("generate-password", "passwords", "Vault", "Generate Password", "/?page=generate-password", "passwords", 12),
    makeSub("security-audit", "passwords", "Vault", "Security Audit", "/?page=security-audit", "passwords", 13),
    makeSub("favorites", "passwords", "Vault", "Favorites", "/?page=favorites", "passwords", 14),
    makeSub("trash", "passwords", "Vault", "Deleted", "/?page=trash", "passwords", 15),

    makeMain("type-budget", "Budget Manager", "dashboard-card", "/?page=type-budget", "budget", 20),
    makeSub("type-bills", "type-budget", "Budget Manager", "Smart Bills", "/?page=type-bills", "finance", 21),
    makeSub("type-assets", "type-budget", "Budget Manager", "Asset Ledger", "/?page=type-assets", "finance", 22),

    makeMain("type-health-records", "Health", "app", "/?page=type-health-records&tab=dashboard", "health:overview-tabs", 30),
    makeSub("type-medications", "type-health-records", "Health", "Meds", "/?page=type-health-records&tab=meds", "health:medications", 31),
    makeSub("type-pillbox", "type-health-records", "Health", "Pill Box", "/?page=type-health-records&tab=pillbox&door=today", "health:medications", 32),
    makeSub("health:appointments", "type-health-records", "Health", "Appointments", "/?page=type-health-records&tab=appointments", "health:overview-tabs", 33, "calendar"),
    makeSub("type-vitals", "type-health-records", "Health", "Vitals", "/?page=type-health-records&tab=vitals", "health:vitals-bp-reference", 34),
    makeSub("type-lab-results", "type-health-records", "Health", "Lab Results", "/?page=type-health-records&tab=labs", "health:lab-results", 35),
    makeSub("type-health-issues", "type-health-records", "Health", "Health Issues", "/?page=type-health-records&tab=issues", "health:health-issues", 36),
    makeSub("type-condition-explorer", "type-health-records", "Health", "Conditions", "/?page=type-health-records&tab=conditions", "health:condition-explorer", 37),
    makeSub("type-medical-snapshot", "type-health-records", "Health", "Medical Snapshot", "/?page=type-health-records&tab=snapshot", "health:snapshot", 38),
    makeSub("type-visit-hub-notes", "type-health-records", "Health", "Health Notes", "/?page=type-health-records&tab=notes", "health:notes-letters-referrals-questions-summary", 39),
    makeSub("type-visit-hub-letters", "type-health-records", "Health", "Letters", "/?page=type-health-records&tab=letters", "health:notes-letters-referrals-questions-summary", 40),
    makeSub("type-visit-hub-referrals", "type-health-records", "Health", "Referrals", "/?page=type-health-records&tab=referrals", "health:notes-letters-referrals-questions-summary", 41),
    makeSub("type-visit-hub-questions", "type-health-records", "Health", "Questions", "/?page=type-health-records&tab=questions", "health:notes-letters-referrals-questions-summary", 42),
    makeSub("type-visit-hub-summary", "type-health-records", "Health", "Visit Summary", "/?page=type-health-records&tab=summary", "health:notes-letters-referrals-questions-summary", 43),
    makeSub("type-doctor-visit-hub", "type-health-records", "Health", "Doctor Visit Hub", "/doctor-visit-hub?view=visit_mode", "health:overview-tabs", 44, "type-health-records"),
    makeSub("type-health-ai", "type-health-records", "Health", "Dr. AI", "/?page=type-health-records&tab=ai", "dr-ai", 45),
    makeSub("type-health-diary", "type-health-records", "Health", "Health Diary", "/?page=type-health-diary", "health:health-insurance-portals-diary", 46),
    makeSub("type-energy-mood", "type-health-records", "Health", "Energy & Mood", "/?page=type-energy-mood", "health:health-insurance-portals-diary", 47),
    makeSub("type-health-portals", "type-health-records", "Health", "Health Portals", "/?page=type-health-portals", "health:health-insurance-portals-diary", 48),
    makeSub("type-doctors", "type-health-records", "Health", "My Doctors", "/?page=type-health-records&tab=doctors", "health:doctors-and-facilities", 49),
    makeSub("type-medical", "type-health-records", "Health", "Health Insurance", "/?page=type-medical", "health:health-insurance-portals-diary", 50),

    makeMain("calendar", "Calendar", "app", "/calendar", "calendar", 60),

    makeMain("type-social-security", "Social Security & Medicare", "app", "/?page=type-social-security", "health:social-security-app", 70),
    makeSub("ss:dashboard", "type-social-security", "Social Security & Medicare", "Today Overview", "/?page=type-social-security&sstab=dashboard", "health:social-security-app", 71, "type-social-security"),
    makeSub("ss:benefit-summary", "type-social-security", "Social Security & Medicare", "Benefit Summary", "/?page=type-social-security&sstab=benefit-summary", "health:social-security-app", 72, "type-social-security"),
    makeSub("ss:change-ledger", "type-social-security", "Social Security & Medicare", "Change Ledger", "/?page=type-social-security&sstab=change-ledger", "health:social-security-app", 73, "type-social-security"),
    makeSub("ss:cola-tracker", "type-social-security", "Social Security & Medicare", "COLA Tracker", "/?page=type-social-security&sstab=cola-tracker", "health:social-security-app", 74, "type-social-security"),
    makeSub("ss:deposit-log", "type-social-security", "Social Security & Medicare", "Deposit Log", "/?page=type-social-security&sstab=deposit-log", "health:social-security-app", 75, "type-social-security"),
    makeSub("ss:key-figures", "type-social-security", "Social Security & Medicare", "Key Figures", "/?page=type-social-security&sstab=key-figures", "health:social-security-app", 76, "type-social-security"),
    makeSub("ss:medicare-decision", "type-social-security", "Social Security & Medicare", "Medicare & Part B Refusal", "/?page=type-social-security&sstab=medicare-decision", "health:social-security-app", 77, "type-social-security"),
    makeSub("ss:documents", "type-social-security", "Social Security & Medicare", "Paperwork Vault", "/?page=type-social-security&sstab=documents", "health:social-security-app", 78, "type-social-security"),
    makeSub("ss:forms", "type-social-security", "Social Security & Medicare", "Forms", "/?page=type-social-security&sstab=forms", "health:social-security-app", 79, "type-social-security"),
    makeSub("ss:notices", "type-social-security", "Social Security & Medicare", "Notices", "/?page=type-social-security&sstab=notices", "health:social-security-app", 80, "type-social-security"),
    makeSub("ss:correspondence", "type-social-security", "Social Security & Medicare", "Correspondence Log", "/?page=type-social-security&sstab=correspondence", "health:social-security-app", 81, "type-social-security"),
    makeSub("ss:contacts", "type-social-security", "Social Security & Medicare", "Contacts", "/?page=type-social-security&sstab=contacts", "health:social-security-app", 82, "type-social-security"),
    makeSub("ss:links", "type-social-security", "Social Security & Medicare", "Websites & Links", "/?page=type-social-security&sstab=links", "health:social-security-app", 83, "type-social-security"),
    makeSub("ss:help-center", "type-social-security", "Social Security & Medicare", "Help Center", "/?page=type-social-security&sstab=help-center", "health:social-security-app", 84, "type-social-security"),
    makeSub("ss:info-cards", "type-social-security", "Social Security & Medicare", "Info Cards", "/?page=type-social-security&sstab=info-cards", "health:social-security-app", 85, "type-social-security"),
    makeSub("ss:tasks", "type-social-security", "Social Security & Medicare", "Tasks", "/?page=type-social-security&sstab=tasks", "health:social-security-app", 86, "type-social-security"),
    makeSub("ss:notes", "type-social-security", "Social Security & Medicare", "Notes", "/?page=type-social-security&sstab=notes", "health:social-security-app", 87, "type-social-security"),
    makeSub("ss:settings", "type-social-security", "Social Security & Medicare", "SS Settings", "/?page=type-social-security&sstab=settings", "health:social-security-app", 88, "type-social-security"),

    makeMain("secure-database", "Database", "app", "/?page=secure-database", "secure-database", 100),
    makeMain("type-app-dev-journal", "App Dev Journal", "app", "/?page=type-app-dev-journal", "knowledge", 110),
    makeMain("type-ag-tracker", "AG Account Tracker", "app", "/?page=type-ag-tracker", "knowledge", 120),
    makeMain("type-gdft", "Gym Day Fit Tracker", "app", "/?page=type-gdft", "health:health-insurance-portals-diary", 130),

    makeMain("type-sticky-notes", "Sticky Notes", "app", "/?page=type-sticky-notes", "sticky-notes", 140),
    makeSub("type-secure-notes", "type-sticky-notes", "Sticky Notes", "Secure Notes", "/?page=type-secure-notes", "passwords", 141),

    makeMain("type-goals", "Goals", "dashboard-card", "/?page=type-goals", "goals", 150),
    makeSub("type-habits", "type-goals", "Goals", "Habit Stack", "/?page=type-habits", "goals", 151),

    makeMain("type-business", "Business", "dashboard-card", "/?page=type-business", "finance", 160),
    makeSub("type-clients", "type-business", "Business", "Clients", "/?page=type-clients", "finance", 161),

    // --- QUICK TOOLS DASHBOARD CARDS ---
    makeMain("type-subscriptions", "Subscriptions", "dashboard-card", "/?page=type-subscriptions", "social", 170),
    makeMain("type-vehicles", "Auto", "dashboard-card", "/?page=type-vehicles", "auto", 180),
    makeSub("auto:vehicles", "type-vehicles", "Auto", "Vehicles", "/?page=type-vehicles", "auto", 181, "type-vehicles"),
    makeSub("type-vehicle-docs", "type-vehicles", "Auto", "Registration & Docs", "/?page=type-vehicle-docs", "auto", 182),
    makeSub("type-maintenance", "type-vehicles", "Auto", "Maintenance Logs", "/?page=type-maintenance", "auto", 183),

    makeMain("type-travel", "Travel", "dashboard-card", "/?page=type-travel", "mobility", 190),

    makeMain("type-digital-life", "Social", "dashboard-card", "/?page=type-digital-life", "social", 200),
    makeSub("type-social", "type-digital-life", "Social", "Social Media", "/?page=type-social", "social", 201),
    makeSub("type-social-audit", "type-digital-life", "Social", "Social Media Security Audit", "/?page=type-social-audit", "social", 202),

    makeMain("type-diary", "Diary", "dashboard-card", "/?page=type-diary", "social", 210),
    makeMain("type-media", "Media", "dashboard-card", "/?page=type-media", "media", 220),
    makeMain("contacts", "Contacts", "dashboard-card", "/?page=contacts", "contacts", 230),
    makeMain("todo", "ToDo", "dashboard-card", "/?page=todo", "todo", 240),
  ]
  return items
}

/**
 * Builds a nested parent -> children tree from flat records.
 * Orphaned sub-apps (missing parent) are promoted to top-level so nothing is lost.
 */
export type AppMapSortMode = "custom" | "manual" | "az" | "za" | "newest" | "oldest" | "status" | "updated"

export function buildAppMapTree(
  records: SlhAppMapRecord[],
  sortBy: AppMapSortMode = "az",
  manualOrderIds: string[] = []
): SlhAppMapTreeNode[] {
  const byId = new Map<string, SlhAppMapTreeNode>()
  const idByRegistry = new Map<string, string>()
  for (const r of records || []) {
    byId.set(r.id, { record: r, children: [] })
    if (r.registry_id) idByRegistry.set(r.registry_id, r.id)
  }

  // Parents ALWAYS come from the registry catalog for registry items (prevents stray drag-to-reparent nesting)
  const catalogParentByReg = new Map<string, string | null>()
  for (const item of buildSlhRegistryCatalog()) {
    catalogParentByReg.set(item.registry_id, item.parent_registry_id || null)
  }

  const roots: SlhAppMapTreeNode[] = []
  for (const node of byId.values()) {
    let pid: string | null = null
    if (node.record.registry_id && catalogParentByReg.has(node.record.registry_id)) {
      const parentReg = catalogParentByReg.get(node.record.registry_id)
      if (parentReg && idByRegistry.has(parentReg)) {
        pid = idByRegistry.get(parentReg)!
      }
    } else {
      pid = node.record.parent_id || null
    }
    if (pid && pid !== node.record.id && byId.has(pid)) {
      byId.get(pid)!.children.push(node)
    } else {
      roots.push(node)
    }
  }

  const manualIndex = new Map<string, number>()
  manualOrderIds.forEach((id, idx) => manualIndex.set(id, idx))

  const compare = (a: SlhAppMapTreeNode, b: SlhAppMapTreeNode): number => {
    if (sortBy === "az") {
      return a.record.name.localeCompare(b.record.name)
    }
    if (sortBy === "za") {
      return b.record.name.localeCompare(a.record.name)
    }
    if (sortBy === "status") {
      return (
        a.record.status.localeCompare(b.record.status) ||
        a.record.name.localeCompare(b.record.name)
      )
    }
    if (sortBy === "updated" || sortBy === "newest") {
      const ta = Date.parse(a.record.updated_at || "") || 0
      const tb = Date.parse(b.record.updated_at || "") || 0
      return tb - ta || a.record.name.localeCompare(b.record.name)
    }
    if (sortBy === "oldest") {
      const ta = Date.parse(a.record.updated_at || "") || 0
      const tb = Date.parse(b.record.updated_at || "") || 0
      return ta - tb || a.record.name.localeCompare(b.record.name)
    }
    if (sortBy === "manual" || sortBy === "custom") {
      const ai = manualIndex.has(a.record.id) ? manualIndex.get(a.record.id)! : Number.POSITIVE_INFINITY
      const bi = manualIndex.has(b.record.id) ? manualIndex.get(b.record.id)! : Number.POSITIVE_INFINITY
      if (ai !== bi) return ai - bi
      return a.record.name.localeCompare(b.record.name)
    }
    return a.record.name.localeCompare(b.record.name)
  }

  const sortRec = (list: SlhAppMapTreeNode[]) => {
    list.sort(compare)
    for (const n of list) {
      if (n.children.length > 0) sortRec(n.children)
    }
  }
  sortRec(roots)
  return roots
}

/**
 * Computes an idempotent preview diff between existing DB records and the registry catalog.
 */
export interface SlhJournalSubAppDef {
  id: string
  name: string
  route: string
  status: string
}

export interface SlhJournalMainAppDef {
  id: string
  name: string // e.g. "SLH-Health"
  appLabel: string // e.g. "Health"
  group: "Core" | "Quick Tools"
  route: string
  subApps: SlhJournalSubAppDef[]
}

const CORE_MAIN_IDS: Array<{ id: string; label: string; route: string }> = [
  { id: "type-health-records", label: "Health", route: "/?page=type-health-records&tab=dashboard" },
  { id: "calendar", label: "Calendar", route: "/calendar" },
  { id: "type-social-security", label: "Social Security & Medicare", route: "/?page=type-social-security" },
  { id: "secure-database", label: "Database", route: "/?page=secure-database" },
  { id: "type-app-dev-journal", label: "App Dev Journal", route: "/?page=type-app-dev-journal" },
  { id: "type-ag-tracker", label: "AG Account Tracker", route: "/?page=type-ag-tracker" },
  { id: "type-gdft", label: "Gym Day Fit Tracker", route: "/?page=type-gdft" },
  { id: "type-sticky-notes", label: "Sticky Notes", route: "/?page=type-sticky-notes" },
  { id: "passwords", label: "Vault", route: "/?page=passwords" },
  { id: "type-business", label: "Business", route: "/?page=type-business" },
  { id: "type-goals", label: "Goals", route: "/?page=type-goals" },
  { id: "type-budget", label: "Budget Manager", route: "/?page=type-budget" },
]

const QUICK_TOOL_MAIN_IDS: Array<{ id: string; label: string; route: string }> = [
  { id: "financial-cards", label: "Financial Cards", route: "/?page=financial-cards" },
  { id: "type-subscriptions", label: "Subscriptions", route: "/?page=type-subscriptions" },
  { id: "type-digital-life", label: "Social", route: "/?page=type-digital-life" },
  { id: "type-diary", label: "Diary", route: "/?page=type-diary" },
  { id: "type-media", label: "Media", route: "/?page=type-media" },
  { id: "type-travel", label: "Travel", route: "/?page=type-travel" },
  { id: "contacts", label: "Contacts", route: "/?page=contacts" },
  { id: "todo", label: "ToDo", route: "/?page=todo" },
  { id: "type-vehicles", label: "Auto", route: "/?page=type-vehicles" },
  { id: "home-automation", label: "Home Automation", route: "/?page=home-automation" },
  { id: "memories", label: "Memories", route: "/memories" },
  { id: "paintings", label: "Paintings", route: "/paintings" },
]

export function normalizeSlhAppName(name: string): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/^slh[\s\-_]+/i, "")
    .replace(/\s+/g, " ")
}

/**
 * Builds the merged, deduplicated list of all 24 main SLH apps (12 Core + 12 Quick Tools)
 * and their sub-apps directly from the SLH App Map registry catalog.
 */
export function buildAllSlhAppsForJournal(): {
  apps: SlhJournalMainAppDef[]
  totalMain: number
  totalSubApps: number
} {
  const catalog = buildSlhRegistryCatalog()
  const subsByParent = new Map<string, SlhRegistryCatalogItem[]>()
  for (const item of catalog) {
    if (item.parent_registry_id) {
      const arr = subsByParent.get(item.parent_registry_id) || []
      arr.push(item)
      subsByParent.set(item.parent_registry_id, arr)
    }
  }

  const buildMain = (
    def: { id: string; label: string; route: string },
    group: "Core" | "Quick Tools"
  ): SlhJournalMainAppDef => {
    const rawSubs = subsByParent.get(def.id) || []
    const seenRoutes = new Set<string>([def.route.toLowerCase()])
    const seenIds = new Set<string>([def.id.toLowerCase()])
    const subApps: SlhJournalSubAppDef[] = []
    for (const s of rawSubs) {
      const rKey = String(s.route || "").trim().toLowerCase()
      const idKey = String(s.registry_id || "").trim().toLowerCase()
      if ((rKey && seenRoutes.has(rKey)) || (idKey && seenIds.has(idKey))) {
        continue
      }
      if (rKey) seenRoutes.add(rKey)
      if (idKey) seenIds.add(idKey)
      subApps.push({
        id: s.registry_id,
        name: s.subLabel || s.name.replace(/^SLH-[^›]+›\s*/i, "").trim(),
        route: s.route,
        status: "Stable",
      })
    }
    return {
      id: def.id,
      name: formatSlhAppMapName(def.label),
      appLabel: def.label,
      group,
      route: def.route,
      subApps,
    }
  }

  const apps: SlhJournalMainAppDef[] = [
    ...CORE_MAIN_IDS.map((d) => buildMain(d, "Core")),
    ...QUICK_TOOL_MAIN_IDS.map((d) => buildMain(d, "Quick Tools")),
  ].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))

  const totalSubApps = apps.reduce((sum, a) => sum + a.subApps.length, 0)
  return { apps, totalMain: apps.length, totalSubApps }
}

export function computeRegistrySyncPreview(
  existingRecords: SlhAppMapRecord[],
  catalog: SlhRegistryCatalogItem[] = buildSlhRegistryCatalog()
): SyncPreviewResult {
  const existingByReg = new Map<string, SlhAppMapRecord>()
  for (const rec of existingRecords || []) {
    if (rec.registry_id) existingByReg.set(rec.registry_id, rec)
  }
  const catalogByReg = new Map<string, SlhRegistryCatalogItem>()
  for (const item of catalog) {
    catalogByReg.set(item.registry_id, item)
  }

  const toCreate: SyncDiffItem[] = []
  const toRename: SyncDiffItem[] = []
  const toRetire: SyncDiffItem[] = []
  let unchangedCount = 0

  for (const item of catalog) {
    const existing = existingByReg.get(item.registry_id)
    if (!existing) {
      toCreate.push({
        registry_id: item.registry_id,
        change: "new",
        name: item.name,
        catalogItem: item,
      })
    } else if (existing.name !== item.name || existing.retired) {
      toRename.push({
        registry_id: item.registry_id,
        change: "renamed",
        name: item.name,
        previousName: existing.name,
        existingId: existing.id,
        catalogItem: item,
      })
    } else {
      unchangedCount += 1
    }
  }

  // Registry-backed records no longer in catalog -> Retired (never deleted)
  for (const rec of existingRecords || []) {
    if (!rec.registry_id) continue
    if (!catalogByReg.has(rec.registry_id) && !rec.retired) {
      toRetire.push({
        registry_id: rec.registry_id,
        change: "retired",
        name: rec.name,
        existingId: rec.id,
      })
    }
  }

  return { toCreate, toRename, toRetire, unchangedCount }
}

/**
 * Applies selected registry sync changes non-destructively:
 * - Fills ONLY empty fields (route, icon, help_section, sort_order) on existing records.
 * - NEVER overwrites user-edited fields (summary, features, files, tables, settings_help, known_issues, todo, notes, version, last_commit, status).
 * - Missing registry items become retired = true (never deleted).
 */
export function buildNonDestructiveSyncRows(
  existingRecords: SlhAppMapRecord[],
  preview: SyncPreviewResult,
  selectedRegistryIds: Set<string>,
  userId: string
): {
  creates: Array<Omit<SlhAppMapRecord, "id"> & { parent_registry_id: string | null }>
  updates: Array<Partial<SlhAppMapRecord> & { id: string; registry_id: string | null }>
} {
  const existingByReg = new Map<string, SlhAppMapRecord>()
  for (const r of existingRecords || []) {
    if (r.registry_id) existingByReg.set(r.registry_id, r)
  }

  const creates: Array<Omit<SlhAppMapRecord, "id"> & { parent_registry_id: string | null }> = []
  const updates: Array<Partial<SlhAppMapRecord> & { id: string; registry_id: string | null }> = []

  for (const item of preview.toCreate) {
    if (!selectedRegistryIds.has(item.registry_id) || !item.catalogItem) continue
    const c = item.catalogItem
    creates.push({
      user_id: userId,
      registry_id: c.registry_id,
      parent_id: null,
      parent_registry_id: c.parent_registry_id,
      kind: c.kind,
      name: c.name,
      route: c.route,
      icon: c.icon,
      help_section: c.help_section,
      status: "Stable",
      summary: "",
      features: [],
      files: [],
      tables: [],
      settings_help: [],
      known_issues: "",
      todo: "",
      notes: "",
      version: "",
      last_commit: null,
      retired: false,
      sort_order: c.sort_order,
    })
  }

  for (const item of preview.toRename) {
    if (!selectedRegistryIds.has(item.registry_id) || !item.catalogItem) continue
    const existing = existingByReg.get(item.registry_id)
    if (!existing) continue
    const c = item.catalogItem
    const patch: Partial<SlhAppMapRecord> & { id: string; registry_id: string | null } = {
      id: existing.id,
      registry_id: existing.registry_id,
      name: c.name,
      retired: false,
    }
    // Fill ONLY empty fields — never overwrite user-edited fields
    if (!existing.route?.trim() && c.route) patch.route = c.route
    if (!existing.icon?.trim() && c.icon) patch.icon = c.icon
    if (!existing.help_section?.trim() && c.help_section) patch.help_section = c.help_section
    if (!existing.sort_order && c.sort_order) patch.sort_order = c.sort_order
    updates.push(patch)
  }

  for (const item of preview.toRetire) {
    if (!selectedRegistryIds.has(item.registry_id)) continue
    const existing = existingByReg.get(item.registry_id)
    if (!existing) continue
    updates.push({
      id: existing.id,
      registry_id: existing.registry_id,
      retired: true,
      status: existing.status === "Stable" ? "Retired" : existing.status,
    })
  }

  return { creates, updates }
}

/**
 * Merges scan output into ONLY empty `files` and `tables` fields on matching registry_id records.
 */
export function buildScanImportUpdates(
  existingRecords: SlhAppMapRecord[],
  scan: ScanModulePayload
): Array<{ id: string; files?: string[]; tables?: string[] }> {
  const modules = scan?.modules || {}
  const updates: Array<{ id: string; files?: string[]; tables?: string[] }> = []

  for (const rec of existingRecords || []) {
    if (!rec.registry_id) continue
    const scanned = modules[rec.registry_id]
    if (!scanned) continue

    const patch: { id: string; files?: string[]; tables?: string[] } = { id: rec.id }
    const hasFiles = Array.isArray(rec.files) && rec.files.length > 0
    const hasTables = Array.isArray(rec.tables) && rec.tables.length > 0

    if (!hasFiles && Array.isArray(scanned.files) && scanned.files.length > 0) {
      patch.files = scanned.files
    }
    if (!hasTables && Array.isArray(scanned.tables) && scanned.tables.length > 0) {
      patch.tables = scanned.tables
    }

    if (patch.files || patch.tables) {
      updates.push(patch)
    }
  }

  return updates
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "OpenAI/Stripe-style key (sk-)", regex: /\bsk-[A-Za-z0-9_-]{12,}/ },
  { label: "Google API key (AIza)", regex: /\bAIza[0-9A-Za-z_-]{20,}/ },
  { label: "JWT token (eyJ)", regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { label: "GitHub token (ghp_/gho_)", regex: /\bgh[po]_[A-Za-z0-9]{20,}/ },
  { label: "Private key block", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: "Long random-looking token",
    regex: /(?<![/\w.-])[A-Za-z0-9+/=_-]{36,}(?![/\w.-])/,
  },
]

/**
 * Detects secret-like strings in user input (warns only, never blocks saving).
 * Ignores normal file paths containing slashes.
 */
export function detectSecretLikeContent(text: string): { hasWarning: boolean; reasons: string[] } {
  if (!text || typeof text !== "string") return { hasWarning: false, reasons: [] }
  const reasons: string[] = []
  for (const pat of SECRET_PATTERNS) {
    if (pat.regex.test(text)) {
      // Extra guard for long random token: require mix of letters + digits so normal long words/hyphenated phrases don't false-positive
      if (pat.label === "Long random-looking token") {
        const matches = text.match(/(?<![/\w.-])[A-Za-z0-9+/=_-]{36,}(?![/\w.-])/g) || []
        const suspicious = matches.some((m) => /[A-Z]/.test(m) && /[a-z]/.test(m) && /[0-9]/.test(m))
        if (!suspicious) continue
      }
      reasons.push(pat.label)
    }
  }
  return { hasWarning: reasons.length > 0, reasons }
}

export function exportAppMapAsJson(
  records: SlhAppMapRecord[],
  logsByRecordId: Record<string, SlhAppMapLogEntry[]> = {}
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      schema: "slh_app_map_v1",
      count: records.length,
      records: records.map((r) => ({
        ...r,
        changelog: logsByRecordId[r.id] || [],
      })),
    },
    null,
    2
  )
}

export function exportAppMapAsMarkdown(
  records: SlhAppMapRecord[],
  logsByRecordId: Record<string, SlhAppMapLogEntry[]> = {}
): string {
  const tree = buildAppMapTree(records, "custom")
  const lines: string[] = [
    "# SLH App Map",
    "",
    `Exported: ${new Date().toISOString()}`,
    "",
  ]

  const renderNode = (node: SlhAppMapTreeNode, depth: number) => {
    const r = node.record
    const heading = depth === 0 ? "##" : "###"
    const retiredTag = r.retired ? " [RETIRED]" : ""
    lines.push(`${heading} ${r.name}${retiredTag}`)
    lines.push(`- **Status:** ${r.status} | **Kind:** ${r.kind} | **Route:** \`${r.route || "-"}\``)
    if (r.version || r.last_commit) {
      lines.push(`- **Version:** ${r.version || "-"} | **Last commit:** ${r.last_commit || "-"}`)
    }
    if (r.summary) lines.push(`- **Summary:** ${r.summary}`)
    if (Array.isArray(r.features) && r.features.length > 0) {
      lines.push(`- **Features:** ${r.features.join(", ")}`)
    }
    if (Array.isArray(r.files) && r.files.length > 0) {
      lines.push(`- **Files:** ${r.files.map((f) => `\`${f}\``).join(", ")}`)
    }
    if (Array.isArray(r.tables) && r.tables.length > 0) {
      lines.push(`- **Tables:** ${r.tables.map((t) => `\`${t}\``).join(", ")}`)
    }
    if (r.known_issues) lines.push(`- **Known issues:** ${r.known_issues}`)
    if (r.todo) lines.push(`- **To-Do:** ${r.todo}`)
    if (r.notes) lines.push(`- **Notes:** ${r.notes}`)
    const logs = logsByRecordId[r.id] || []
    if (logs.length > 0) {
      lines.push(`- **Changelog:**`)
      for (const l of logs) {
        lines.push(`  - ${l.entry_date}: ${l.text}${l.commit ? ` (\`${l.commit}\`)` : ""}`)
      }
    }
    lines.push("")
    for (const c of node.children) renderNode(c, depth + 1)
  }

  for (const root of tree) renderNode(root, 0)
  return lines.join("\n")
}
