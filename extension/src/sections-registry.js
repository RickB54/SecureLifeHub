// Mirrors SLH Core Apps / Quick Tools layout, merged Menu apps, Social Security sub-sections,
// and the exact 22-allowed / 4-denied App Access Control defaults.

export const DEFAULT_ALLOWED_APP_IDS = new Set([
  "passwords",
  "financial-cards",
  "type-subscriptions",
  "type-vehicles",
  "type-business",
  "type-clients",
  "type-digital-life",
  "type-diary",
  "type-goals",
  "type-habits",
  "type-tasks",
  "type-travel",
  "type-secure-notes",
  "type-budget",
  "type-bills",
  "type-assets",
  "security-audit",
  "type-health-records",
  "calendar",
  "secure-database",
  "type-gdft",
  "type-sticky-notes",
]);

export const SOCIAL_SECURITY_SUBSECTIONS = [
  { id: "ss:dashboard", label: "Today Overview", group: "Today", sstab: "dashboard" },
  { id: "ss:benefit-summary", label: "Benefit Summary", group: "My Benefits", sstab: "benefit-summary" },
  { id: "ss:change-ledger", label: "Change Ledger", group: "My Benefits", sstab: "change-ledger" },
  { id: "ss:cola-tracker", label: "COLA Tracker", group: "My Benefits", sstab: "cola-tracker" },
  { id: "ss:deposit-log", label: "Deposit Log", group: "My Benefits", sstab: "deposit-log" },
  { id: "ss:key-figures", label: "Key Figures", group: "My Benefits", sstab: "key-figures" },
  { id: "ss:medicare-decision", label: "Medicare & Part B Refusal", group: "Medicare", sstab: "medicare-decision" },
  { id: "ss:documents", label: "Paperwork Vault", group: "Paperwork", sstab: "documents" },
  { id: "ss:forms", label: "Forms", group: "Paperwork", sstab: "forms" },
  { id: "ss:notices", label: "Notices", group: "Paperwork", sstab: "notices" },
  { id: "ss:correspondence", label: "Correspondence Log", group: "Contacts & Links", sstab: "correspondence" },
  { id: "ss:contacts", label: "Contacts", group: "Contacts & Links", sstab: "contacts" },
  { id: "ss:links", label: "Websites & Links", group: "Contacts & Links", sstab: "links" },
  { id: "ss:help-center", label: "Help Center", group: "Help", sstab: "help-center" },
  { id: "ss:info-cards", label: "Info Cards", group: "Help", sstab: "info-cards" },
  { id: "ss:tasks", label: "Tasks", group: "Tools", sstab: "tasks" },
  { id: "ss:notes", label: "Notes", group: "Tools", sstab: "notes" },
  { id: "ss:settings", label: "SS Settings", group: "Tools", sstab: "settings" },
];

export const CORE_APPS_REGISTRY = [
  {
    id: "passwords",
    label: "Vault",
    icon: "🔑",
    inExtensionTab: "vault",
    children: [
      { id: "financial-cards", label: "Financial Cards", icon: "💳", inExtensionTab: "cards", isShortcut: true },
      { id: "security-audit", label: "Security Audit", icon: "🛡️" },
    ],
  },
  {
    id: "type-budget",
    label: "Budget Manager",
    icon: "📊",
    children: [
      { id: "type-bills", label: "Smart Bills", icon: "🧾" },
      { id: "type-assets", label: "Asset Ledger", icon: "🏦" },
    ],
  },
  { id: "type-health-records", label: "Health", icon: "❤️", children: [] },
  { id: "calendar", label: "Calendar", icon: "📅", path: "/calendar", children: [] },
  {
    id: "type-social-security",
    label: "Social Security & Medicare",
    icon: "🏛️",
    children: SOCIAL_SECURITY_SUBSECTIONS.map((s) => ({
      id: s.id,
      parentPermId: "type-social-security",
      label: s.label,
      group: s.group,
      sstab: s.sstab,
      icon: "•",
    })),
  },
  {
    id: "type-business",
    label: "Business",
    icon: "💼",
    children: [{ id: "type-clients", label: "Clients", icon: "👥" }],
  },
  { id: "type-tasks", label: "Task Architect", icon: "✅", children: [] },
  {
    id: "type-goals",
    label: "Goals",
    icon: "🎯",
    children: [{ id: "type-habits", label: "Habit Stack", icon: "⚡" }],
  },
  { id: "secure-database", label: "Database", icon: "🗄️", children: [] },
  { id: "type-gdft", label: "Gym Day Fit Tracker", icon: "🏋️", children: [] },
  { id: "type-app-dev-journal", label: "App Dev Journal", icon: "📘", children: [] },
  { id: "type-ag-tracker", label: "AG Account Tracker", icon: "📈", children: [] },
  {
    id: "type-sticky-notes",
    label: "Sticky Notes",
    icon: "🗒️",
    children: [{ id: "type-secure-notes", label: "Secure Notes", icon: "📝" }],
  },
];

export const QUICK_TOOLS_REGISTRY = [
  { id: "financial-cards", label: "Financial Cards", icon: "💳", inExtensionTab: "cards", children: [] },
  { id: "type-subscriptions", label: "Subscriptions", icon: "⚡", children: [] },
  { id: "type-digital-life", label: "Social", icon: "🌐", children: [] },
  { id: "type-diary", label: "Diary", icon: "📓", children: [] },
  { id: "type-media", label: "Media", icon: "🖼️", children: [] },
  {
    id: "type-travel",
    label: "Travel",
    icon: "✈️",
    children: [{ id: "type-vehicles", label: "Vehicles", icon: "🚗" }],
  },
];

export function resolveAccess(accessState, appId) {
  if (!accessState) return "none";
  if (accessState.mustChangePassword) return "none";
  if (accessState.isAdmin) return "full";
  if (accessState.permissions && appId in accessState.permissions) {
    return accessState.permissions[appId];
  }
  return DEFAULT_ALLOWED_APP_IDS.has(appId) ? "full" : "none";
}

export function buildWebAppUrl(baseUrl, item) {
  const cleanBase = String(baseUrl || "https://securelifehub.netlify.app").replace(/\/+$/, "");
  if (item.path) return `${cleanBase}${item.path}`;
  if (item.sstab) return `${cleanBase}/?page=type-social-security&sstab=${encodeURIComponent(item.sstab)}`;
  return `${cleanBase}/?page=${encodeURIComponent(item.id)}`;
}
