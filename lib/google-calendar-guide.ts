export type GoogleConnectionMode = "testing" | "published_unverified" | "verified"

export interface GoogleCalendarGuideConfig {
  mode: GoogleConnectionMode
  appNameShownByGoogle: string
  contactForHelp: string
}

export const DEFAULT_GCAL_GUIDE_CONFIG: GoogleCalendarGuideConfig = {
  mode: "published_unverified",
  appNameShownByGoogle: "Secure Life Hub",
  contactForHelp: "Ask Rick",
}

export const SHORT_GCAL_TOOLTIP_TEXT =
  "Connect your own Google Calendar. You may see a Google warning screen first. That is expected. Tap for the setup steps."

export const GCAL_BANNER_DISMISSED_KEY_PREFIX = "slh_gcal_guide_banner_dismissed_v1"

export function getGcalBannerStorageKey(userId?: string | null): string {
  const safeUser = (userId || "anon").trim() || "anon"
  return `${GCAL_BANNER_DISMISSED_KEY_PREFIX}_${safeUser}`
}

export function isGcalBannerDismissed(
  userId?: string | null,
  storage?: Pick<Storage, "getItem"> | null
): boolean {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return false
  try {
    return store.getItem(getGcalBannerStorageKey(userId)) === "1"
  } catch {
    return false
  }
}

export function setGcalBannerDismissed(
  userId: string | null | undefined,
  dismissed: boolean,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
  if (!store) return
  try {
    const key = getGcalBannerStorageKey(userId)
    if (dismissed) {
      store.setItem(key, "1")
    } else {
      store.removeItem(key)
    }
  } catch {
    // ignore storage errors
  }
}

export function normalizeGcalGuideConfig(
  raw?: Partial<GoogleCalendarGuideConfig> | null
): GoogleCalendarGuideConfig {
  const mode: GoogleConnectionMode =
    raw?.mode === "testing" || raw?.mode === "verified" || raw?.mode === "published_unverified"
      ? raw.mode
      : DEFAULT_GCAL_GUIDE_CONFIG.mode
  const appNameShownByGoogle =
    (raw?.appNameShownByGoogle || "").trim() || DEFAULT_GCAL_GUIDE_CONFIG.appNameShownByGoogle
  const contactForHelp =
    (raw?.contactForHelp || "").trim() || DEFAULT_GCAL_GUIDE_CONFIG.contactForHelp
  return { mode, appNameShownByGoogle, contactForHelp }
}

export interface GoogleCalendarGuideTroubleshootingItem {
  issue: string
  fix: string
}

export interface GoogleCalendarGuideContent {
  title: string
  mode: GoogleConnectionMode
  modeNotice: string | null
  whatThisDoes: string
  whatItNeverDoes: string
  steps: string[]
  whyTheWarning: string | null
  toStopSharing: string
  troubleshooting: GoogleCalendarGuideTroubleshootingItem[]
}

export function buildGoogleCalendarGuideContent(
  rawConfig?: Partial<GoogleCalendarGuideConfig> | null
): GoogleCalendarGuideContent {
  const cfg = normalizeGcalGuideConfig(rawConfig)
  const appName = cfg.appNameShownByGoogle
  const contact = cfg.contactForHelp

  const steps: string[] = [
    'Tap "Connect Google Calendar".',
    "Choose the Google account that has your calendar.",
  ]

  let modeNotice: string | null = null
  let whyTheWarning: string | null = null

  if (cfg.mode === "testing") {
    modeNotice = `Testing mode: your Google email must be added by the app owner first (${contact}), and Google asks you to reconnect about once a week.`
    steps.push(
      `Make sure your Google email has been added as a tester (${contact}). When you see "Google hasn't verified this app", tap "Advanced", then tap "Go to ${appName} (unsafe)".`
    )
    whyTheWarning =
      "Google shows this warning while an app is in private testing mode and has not finished public review. Only connect if you trust the person who gave you this app. While in testing mode, you will need to reconnect about once a week."
  } else if (cfg.mode === "published_unverified") {
    steps.push(
      `You may see a screen saying "Google hasn't verified this app". This is expected while the app is private to family and friends. Tap "Advanced", then tap "Go to ${appName} (unsafe)". (If you see "This app is in testing mode", ${contact} to add your email first.)`
    )
    whyTheWarning =
      "Google shows it for apps that have not finished its public review. Only connect if you trust the person who gave you this app."
  }
  // In "verified" mode, the warning step and "Why the warning?" section are hidden.

  steps.push(
    'On the next screen, check the box to allow calendar access, then tap "Continue".',
    "You return to the app and your events appear. Tap Refresh to update them."
  )

  const troubleshooting: GoogleCalendarGuideTroubleshootingItem[] = [
    {
      issue: "No events showing",
      fix: "Check that you signed in with the right Google account and that the right calendar is selected in Filters or Calendar Settings, then tap Refresh.",
    },
    {
      issue: '"Access blocked" or "Error 403 access_denied"',
      fix: `The owner needs to add your email as a tester. Send your Google email to get added (${contact}).`,
    },
  ]

  if (cfg.mode !== "verified") {
    troubleshooting.push({
      issue: "Connection stopped working after about a week",
      fix: "Tap Reconnect. This happens while the app is in testing mode.",
    })
  }

  troubleshooting.push({
    issue: "Work or school Google account blocked",
    fix: "Work or school Google accounts may block third-party apps. Use a personal Google account instead.",
  })

  return {
    title: "Connect your Google Calendar",
    mode: cfg.mode,
    modeNotice,
    whatThisDoes:
      "Shows your own Google Calendar events inside this app. Only you can see your calendar. Other users never see it, and the app owner cannot read your events.",
    whatItNeverDoes:
      "It does not send your medications or health information to Google Calendar.",
    steps,
    whyTheWarning,
    toStopSharing:
      "Tap Disconnect on the Calendar page, or remove access any time at myaccount.google.com/permissions.",
    troubleshooting,
  }
}
