"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { ensurePinReset1234 } from "@/lib/pin-security"
import { useLogoTapAction } from "@/lib/appearance-settings"
import {
  defaultDevicePrefs,
  defaultStickyButtonPrefs,
  getStickyButtonDevice,
  loadStickyButtonPrefs,
  saveStickyButtonPrefs,
  STICKY_BTN_PREFS_EVENT,
  type StickyButtonCorner,
  type StickyButtonDevice,
  type StickyButtonPrefs,
} from "@/lib/sticky-button-prefs"
import {
  VOICE_LANGUAGE_OPTIONS,
  getVoiceInputEnabled,
  getVoiceInputLanguagePref,
  setVoiceInputEnabled,
  setVoiceInputLanguagePref,
} from "@/lib/voice-dictation"
import {
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Database,
  Activity,
  Download,
  Upload,
  Shield,
  Clock,
  ToggleLeft,
  ToggleRight,
  Check,
  X,
  FileJson,
  AlertCircle,
  Save,
  ChevronDown,
  ChevronUp,
  Trash,
  ChevronRight,
  Maximize,
  Minimize,
  Moon,
  Sun,
  RotateCcw,
  StickyNote,
  User,
  Mail,
  Globe,
  FolderTree,
  Grid,
  HelpCircle,
  Target,
  Plus,
  Calendar as CalendarIcon
} from "lucide-react"
import { DASHBOARD_APP_CONFIG, DASHBOARD_CORE_APPS, DASHBOARD_QUICK_TOOLS, DASHBOARD_TILE_LABELS } from "@/lib/dashboard-settings"
import { getRecordsForItem } from "@/lib/export-utils"
import { toast } from "sonner"
import CsvImporter from "./csv-importer"
import JsonImporter from "./json-importer"
import PinAuthScreen from "./security/pin-auth-screen"
import { VaultItem } from "@/hooks/use-vault"
import BackupRecovery from "./settings/backup-recovery"
import ExportData from "./settings/export-data"
import { AdminAppAccessControl } from "./settings/admin-app-access-control"
import { SupabaseEgressSection } from "./settings/SupabaseEgressSection"
import { SyncStatusSection } from "./settings/SyncStatusSection"
import { isEgressAdminEmail } from "@/lib/egress-monitor"
import { supabase } from "@/lib/supabase"
import { getUserLocalItem, setUserLocalItem, removeUserLocalItem } from "@/lib/user-storage"
import { isBankImportEnabled, setBankImportEnabled } from "@/lib/bank-import-engine"
import TwoFactorAuthModal from "@/components/modals/two-factor-auth-modal"
import { DashboardSettingsPanel } from "@/components/dashboard/DashboardSettingsPanel"
import { ModuleIcon } from "@/components/module-icon"
import { MOCKED_HEALTH, MOCKED_BUDGET, MOCKED_PASSWORDS, MOCKED_SUBSCRIPTIONS, MOCKED_GOALS, MOCKED_TASKS } from "@/lib/mock-data"
import { DEMO_MODE_APPS, useDemoMode, type DemoModeAppId } from "@/lib/demo-mode"

// Robust mock identification logic helper
const isItemMock = (r: any) => {
  // 1. Check explicit metadata flags
  if (r.item_metadata?.mock === true || r.item_metadata?.is_mock === true || r.is_mock === true) return true;
  
  // 2. Check heuristically based on known internal demo patterns
  const title = (r.title || "").toLowerCase();
  const patterns = [
    /adobe suite/i,
    /bank account/i,
    /database prod/i,
    /login service/i,
    /membership .* gym/i,
    /server node/i,
    /ssh key .* aws/i,
    /wifi password/i,
    /credit card [0-9]+ - bank [0-9]+/i,
    /membership [0-9]+/i,
    /server [0-9]+/i,
    /database [0-9]+/i,
    /john doe/i,
    /jane doe/i
  ];
  
  const username = ((r.username || r.item_metadata?.username || r.item_metadata?.email || "") + "").toLowerCase();
  const commonMockUsers = ["no username", "db_admin", "member_id", "admin", "root", "user1@example.com"];
  
  if (patterns.some(p => p.test(title))) return true;
  if (commonMockUsers.some(u => username.includes(u))) return true;
  if (username.includes("example.com") && (title.includes("service") || title.includes("login"))) return true;
  
  // Check specific combinations of names that indicate mock data
  if ((title.includes("membership") || title.includes("gym")) && (title.includes("member_id") || title.includes("no username"))) return true;
  if (title.includes("ssh key") && title.includes("aws")) return true;
  if (title.includes("adobe suite")) return true;

  // 3. User information based checks (e.g. John Doe for cards)
  const holder = ((r.item_metadata?.name || r.item_metadata?.cardHolder || "") + "").toUpperCase();
  if (holder === "JOHN DOE") return true;

  return false;
};

const MAIN_SETTINGS_SECTIONS_LS_KEY = "slh_main_settings_sections_v1"

type MainSettingsSectionId =
  | "account"
  | "security"
  | "automation"
  | "appearance"
  | "chromeExtension"
  | "stickyButton"
  | "moduleAccess"
  | "supabaseEgress"
  | "syncStatus"
  | "adminAppAccess"
  | "dataManagement"
  | "dangerZone"

const SETTINGS_CARD_ACCENTS: Record<
  string,
  { border: string; titleText: string; iconText: string }
> = {
  blue: {
    border: "border-slate-800",
    titleText: "text-blue-300",
    iconText: "text-blue-400",
  },
  purple: {
    border: "border-slate-800",
    titleText: "text-purple-300",
    iconText: "text-purple-400",
  },
  amber: {
    border: "border-amber-500/30",
    titleText: "text-amber-300",
    iconText: "text-amber-400",
  },
  emerald: {
    border: "border-emerald-500/30",
    titleText: "text-emerald-300",
    iconText: "text-emerald-400",
  },
  red: {
    border: "border-rose-500/30",
    titleText: "text-rose-300",
    iconText: "text-rose-400",
  },
  cyan: {
    border: "border-cyan-500/30",
    titleText: "text-cyan-300",
    iconText: "text-cyan-400",
  },
}

const SettingsCard = ({
  title,
  icon: Icon,
  children,
  color = "blue",
  onOpenHelp,
  className = "",
  helpId,
  hideHeaderHelp = false,
  isOpen = true,
  onToggle,
  badge,
}: any) => {
  const accent = SETTINGS_CARD_ACCENTS[color] || SETTINGS_CARD_ACCENTS.blue
  return (
    <div
      className={`rounded-2xl border ${accent.border} bg-slate-900/60 overflow-hidden ${className}`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={() => onToggle?.()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onToggle?.()
          }
        }}
        className="w-full px-3.5 py-2.5 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between gap-2 text-left cursor-pointer select-none transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          {Icon && <Icon className={`h-4 w-4 shrink-0 ${accent.iconText}`} />}
          <span className={`text-xs font-black uppercase tracking-wider truncate ${accent.titleText}`}>
            {title}
          </span>
          {badge && (
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300 shrink-0">
              {badge}
            </span>
          )}
        </div>
        {!hideHeaderHelp && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenHelp?.(helpId || "settings")
            }}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors focus:outline-none shrink-0 cursor-pointer"
            title={`Explain ${title}`}
            aria-label={`Explain ${title}`}
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        )}
      </div>
      {isOpen && (
        <div className="p-4 border-t border-white/10 space-y-4">
          {children}
        </div>
      )}
    </div>
  )
}

export default function Settings({
  records,
  items,
  folders,
  addItem,
  addFolder,
  bulkAddItems,
  updateItem,
  deleteItem,
  theme,
  toggleTheme,
  autoLockTimeout,
  setAutoLockTimeout,
  twoFactorEnabled,
  setTwoFactorEnabled,
  startupPage,
  setStartupPage,
  isFullscreen,
  setIsFullscreen,
  onOpenHelp
}: {
  records: any[]
  items: any[]
  folders: any[]
  addItem?: any
  addFolder?: any
  bulkAddItems?: (items: any[]) => Promise<void>
  updateItem?: any
  deleteItem?: any
  theme?: string
  toggleTheme?: () => void
  autoLockTimeout: number
  setAutoLockTimeout: (value: number) => void
  twoFactorEnabled: boolean
  setTwoFactorEnabled: (enabled: boolean) => void
  startupPage?: string
  setStartupPage?: (page: string) => void
  isFullscreen?: boolean
  setIsFullscreen?: (val: boolean) => void
  onOpenHelp?: (targetId?: string) => void
}) {
  const currentTheme = theme || "dark";
  const globalToggleTheme = toggleTheme || (() => {});
  const router = useRouter()
  // Security audit data (Mock for now, needs real calculation later)
  const [securityAuditData, setSecurityAuditData] = useState({
    score: 36,
    reused: 138,
    lastChange: "11 months ago",
    passwordsData: [],
  })

  // State for master password change
  const [masterPassword, setMasterPassword] = useState("")
  const [confirmMasterPassword, setConfirmMasterPassword] = useState("")

  // State for notification
  const [notification, setNotification] = useState({ show: false, message: "", type: "" })

  // State for backup/restore
  const [backupFrequency, setBackupFrequency] = useState("daily")

  // State for auto-fill toggle
  const [autoFillEnabled, setAutoFillEnabled] = useState(false)

  // State for Import Tool visibility
  const [showImport, setShowImport] = useState(false)
  const [preferencesItemId, setPreferencesItemId] = useState<string | null>(null)

  // State for import mode
  const [importMode, setImportMode] = useState<"csv" | "json">("json")
  const [isDangerZoneUnlocked, setIsDangerZoneUnlocked] = useState(false)
  const [showPinScreen, setShowPinScreen] = useState(false)
  const [biometricEnabled, setBiometricEnabled] = useState(false)
  const [sessionDurationDays, setSessionDurationDays] = useState(90)
  const [showSessionHelp, setShowSessionHelp] = useState(false)
  const [selectedWipeIds, setSelectedWipeIds] = useState<string[]>([])
  const [isBulkDeleting, setIsBulkDeleting] = useState(false)
  const [show2FA, setShow2FA] = useState(false)
  const [isCustomTimer, setIsCustomTimer] = useState(false)
  const [customTimerValue, setCustomTimerValue] = useState("")
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({})

  const [downloadingExtension, setDownloadingExtension] = useState(false)
  const [extAutoSignIn, setExtAutoSignIn] = useState(true)
  const [extSignOutLocks, setExtSignOutLocks] = useState(false)

  const handleDownloadExtension = async () => {
    setDownloadingExtension(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        toast.error("Please sign in to download the Chrome Extension.")
        return
      }
      const resp = await fetch("/api/extension/download", {
        method: "GET",
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}))
        toast.error(err?.error || "Could not download extension package.")
        return
      }
      const blob = await resp.blob()
      const version = resp.headers.get("X-Extension-Version") || "2.1.0"
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `SLH-Extension-v${version}.zip`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success(`Downloaded SLH-Extension-v${version}.zip`)
    } catch {
      toast.error("Download failed. Check your connection and try again.")
    } finally {
      setDownloadingExtension(false)
    }
  }

  // Collapsible state for all main Settings sections (synced with main Collapse all / Expand all toggle)
  const [openMainSections, setOpenMainSections] = useState<Record<MainSettingsSectionId, boolean>>({
    account: false,
    security: false,
    automation: false,
    appearance: false,
    chromeExtension: false,
    stickyButton: false,
    moduleAccess: false,
    supabaseEgress: false,
    syncStatus: true,
    adminAppAccess: false,
    dataManagement: false,
    dangerZone: false,
  })
  const [globalCollapseSignal, setGlobalCollapseSignal] = useState<{ seq: number; expand: boolean }>({
    seq: 0,
    expand: false,
  })

  useEffect(() => {
    try {
      const raw = localStorage.getItem(MAIN_SETTINGS_SECTIONS_LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setOpenMainSections((prev) => ({
            account: Boolean(parsed.account ?? prev.account),
            security: Boolean(parsed.security ?? prev.security),
            automation: Boolean(parsed.automation ?? prev.automation),
            appearance: Boolean(parsed.appearance ?? prev.appearance),
            chromeExtension: Boolean(parsed.chromeExtension ?? prev.chromeExtension),
            stickyButton: Boolean(parsed.stickyButton ?? prev.stickyButton),
            moduleAccess: Boolean(parsed.moduleAccess ?? prev.moduleAccess),
            supabaseEgress: Boolean(parsed.supabaseEgress ?? prev.supabaseEgress),
            syncStatus: Boolean(parsed.syncStatus ?? prev.syncStatus),
            adminAppAccess: Boolean(parsed.adminAppAccess ?? prev.adminAppAccess),
            dataManagement: Boolean(parsed.dataManagement ?? prev.dataManagement),
            dangerZone: Boolean(parsed.dangerZone ?? prev.dangerZone),
          }))
        }
      }
    } catch {}
  }, [])

  // Deep-link from Admin Dashboard Egress bar (/?page=settings&section=egress or sessionStorage flag)
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const params = new URLSearchParams(window.location.search)
      const fromUrl = params.get("section") === "egress"
      const fromSession = sessionStorage.getItem("slh_settings_focus_section") === "egress"
      if (fromUrl || fromSession) {
        if (fromSession) sessionStorage.removeItem("slh_settings_focus_section")
        setOpenMainSections((prev) => ({ ...prev, supabaseEgress: true }))
        setTimeout(() => {
          document.getElementById("settings-section-egress")?.scrollIntoView({ behavior: "smooth", block: "start" })
        }, 180)
      }
    } catch {}
  }, [])

  const toggleMainSection = (id: MainSettingsSectionId) => {
    setOpenMainSections((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      try {
        localStorage.setItem(MAIN_SETTINGS_SECTIONS_LS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const allMainSectionsExpanded = Object.values(openMainSections).every(Boolean)

  const handleGlobalToggleAll = (expand: boolean) => {
    const next: Record<MainSettingsSectionId, boolean> = {
      account: expand,
      security: expand,
      automation: expand,
      appearance: expand,
      chromeExtension: expand,
      stickyButton: expand,
      moduleAccess: expand,
      supabaseEgress: expand,
      syncStatus: expand,
      adminAppAccess: expand,
      dataManagement: expand,
      dangerZone: expand,
    }
    setOpenMainSections(next)
    try {
      localStorage.setItem(MAIN_SETTINGS_SECTIONS_LS_KEY, JSON.stringify(next))
    } catch {}
    setGlobalCollapseSignal((prev) => ({ seq: prev.seq + 1, expand }))
  }


  const { user, isAdmin, getAppAccess } = useAuth()
  const [stickyBtnPrefs, setStickyBtnPrefs] = useState<StickyButtonPrefs>(() => defaultStickyButtonPrefs())
  const [stickyBtnDeviceTab, setStickyBtnDeviceTab] = useState<StickyButtonDevice>("desktop")

  useEffect(() => {
    if (typeof window === "undefined") return
    setStickyBtnDeviceTab(getStickyButtonDevice(window.innerWidth))
    if (!user?.id) return
    setStickyBtnPrefs(loadStickyButtonPrefs(user.id))
    const onChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail
      if (!detail || detail.userId === user.id) {
        setStickyBtnPrefs(detail?.prefs || loadStickyButtonPrefs(user.id))
      }
    }
    window.addEventListener(STICKY_BTN_PREFS_EVENT, onChanged)
    return () => window.removeEventListener(STICKY_BTN_PREFS_EVENT, onChanged)
  }, [user?.id])

  const updateStickyBtnDevice = (
    dev: StickyButtonDevice,
    patch: Partial<{ visible: boolean; corner: StickyButtonCorner; customPos: { x: number; y: number } | null }>
  ) => {
    if (!user?.id) return
    const next: StickyButtonPrefs = {
      ...stickyBtnPrefs,
      [dev]: { ...stickyBtnPrefs[dev], ...patch },
    }
    setStickyBtnPrefs(saveStickyButtonPrefs(user.id, next))
  }

  const resetStickyBtnDevice = (dev: StickyButtonDevice) => {
    if (!user?.id) return
    const next: StickyButtonPrefs = {
      ...stickyBtnPrefs,
      [dev]: defaultDevicePrefs(),
    }
    setStickyBtnPrefs(saveStickyButtonPrefs(user.id, next))
    toast.success(`Sticky Notes button reset to default (${dev})`)
  }

  useEffect(() => {
    if (typeof window === "undefined" || !user?.id) return
    try {
      const a = localStorage.getItem(`u:${user.id}:slh_ext_auto_signin`)
      const l = localStorage.getItem(`u:${user.id}:slh_ext_signout_locks`)
      setExtAutoSignIn(a !== "false")
      setExtSignOutLocks(l === "true")
    } catch {}
  }, [user?.id])

  const handleToggleExtAutoSignIn = (checked: boolean) => {
    setExtAutoSignIn(checked)
    if (typeof window !== "undefined" && user?.id) {
      try {
        localStorage.setItem(`u:${user.id}:slh_ext_auto_signin`, checked ? "true" : "false")
        window.postMessage(
          { type: "SLH_WEB_EXT_PREFS_UPDATE", autoSignInFromWeb: checked, lockOnWebSignOut: extSignOutLocks },
          window.location.origin
        )
      } catch {}
    }
    toast.success(checked ? "Extension will sign in automatically when you sign in here" : "Automatic extension sign-in turned off")
  }

  const handleToggleExtSignOutLocks = (checked: boolean) => {
    setExtSignOutLocks(checked)
    if (typeof window !== "undefined" && user?.id) {
      try {
        localStorage.setItem(`u:${user.id}:slh_ext_signout_locks`, checked ? "true" : "false")
        window.postMessage(
          { type: "SLH_WEB_EXT_PREFS_UPDATE", autoSignInFromWeb: extAutoSignIn, lockOnWebSignOut: checked },
          window.location.origin
        )
      } catch {}
    }
    toast.success(checked ? "Signing out here will also lock the extension" : "Signing out here will leave the extension unlocked")
  }
  const canAccessBankImport = isAdmin || getAppAccess("bank-import") !== "none"
  const [bankImportOn, setBankImportOn] = useState(false)

  useEffect(() => {
    setBankImportOn(isBankImportEnabled(user?.id))
  }, [user?.id])

  // Load Biometric State + Session Duration (per-user scoped)
  useEffect(() => {
    const uid = user?.id ?? null
    setBiometricEnabled(getUserLocalItem(uid, 'biometric_enabled') === 'true')
    const saved = parseInt(getUserLocalItem(uid, 'session_duration_days') || '90')
    setSessionDurationDays(isNaN(saved) ? 90 : saved)
  }, [user?.id])

  const handleSaveSessionDuration = (days: number) => {
    setSessionDurationDays(days)
    setUserLocalItem(user?.id, 'session_duration_days', days.toString())
    if (!getUserLocalItem(user?.id, 'full_login_timestamp')) {
      setUserLocalItem(user?.id, 'full_login_timestamp', Date.now().toString())
    }
    showNotification(`Session duration set to ${days === 0 ? 'Never expire' : days + ' days'}`)
  }

  const handleToggleBiometric = async () => {
    if (!biometricEnabled) {
      // Enabling Biometrics
      if (!window.PublicKeyCredential) {
        showNotification("Biometrics not supported on this browser", "error")
        return
      }

      try {
        await new Promise(r => setTimeout(r, 300));

        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);

        const currentDomain = typeof window !== 'undefined' ? window.location.hostname : '';

        const credential = await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: {
              name: "Secure Life Hub",
              id: currentDomain === 'localhost' ? 'localhost' : currentDomain
            },
            user: {
              id: Uint8Array.from(user?.id?.substring(0, 16) || 'fallbackuserid12', c => c.charCodeAt(0)),
              name: user?.email || "user@securelifehub.com",
              displayName: user?.user_metadata?.full_name || "SecureLifeHub User"
            },
            pubKeyCredParams: [{ alg: -7, type: "public-key" }],
            authenticatorSelection: {
              userVerification: "required",
              residentKey: "preferred",
              requireResidentKey: false
            },
            timeout: 60000
          }
        });

        if (credential) {
          const cred = credential as PublicKeyCredential;
          const id = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
          localStorage.setItem('biometric_id', id);
          localStorage.setItem('biometric_enabled', 'true')
          setBiometricEnabled(true)
          showNotification("Biometric login enabled for this device")
        }
      } catch (e) {
        console.error("Biometric enrollment failed:", e)
        showNotification("Enrollment failed or cancelled. Note: Some browsers require HTTPS.", "error")
      }
    } else {
      // Disabling
      localStorage.removeItem('biometric_enabled')
      setBiometricEnabled(false)
      showNotification("Biometric login disabled")
    }
  }

  // Load User Preferences on mount
  useEffect(() => {
    // Find preference item
    const prefItem = records.find(r => r.title === "[SYSTEM] User Preferences")
    if (prefItem) {
      setPreferencesItemId(prefItem.id)
      setAutoFillEnabled(prefItem.item_metadata?.auto_fill_enabled === true)
    }
  }, [records]) // Depend on records to re-evaluate if records change

  // Show notification
  const showNotification = (message: string, type = "success") => {
    setNotification({ show: true, message, type })
    setTimeout(() => {
      setNotification({ show: false, message, type: "" })
    }, 3000)
  }

  // Handle toggling 2FA
  const handleToggle2FA = () => {
    if (!twoFactorEnabled) {
      setShow2FA(true)
    } else {
      setTwoFactorEnabled(false)
      localStorage.setItem('hub_2fa_enabled', 'false')
      showNotification("Two-factor authentication disabled")
    }
  }

  // Handle saving master password (updates the signed-in user's own Supabase Auth password)
  const handleSaveMasterPassword = async () => {
    if (masterPassword !== confirmMasterPassword) {
      showNotification("Passwords do not match", "error")
      return
    }

    if (masterPassword.length < 8) {
      showNotification("Password must be at least 8 characters", "error")
      return
    }

    const { error } = await supabase.auth.updateUser({ password: masterPassword })
    if (error) {
      showNotification(error.message || "Could not update password", "error")
      return
    }
    showNotification("Account password updated successfully")
    setMasterPassword("")
    setConfirmMasterPassword("")
  }

  // Handle changing auto-lock timeout
  const handleAutoLockChange = (value: number) => {
    setAutoLockTimeout(value)
  }

  // Handle saving auto-lock timeout
  const handleSaveAutoLock = () => {
    localStorage.setItem("auto_lock_timeout", autoLockTimeout.toString())
    window.dispatchEvent(new CustomEvent('autoLockTimeoutChanged', { detail: { timeout: autoLockTimeout } }))
    showNotification("Auto-lock timeout updated successfully")
  }

  // Handle toggling Auto-Fill
  const handleToggleAutoFill = async () => {
    const newState = !autoFillEnabled
    setAutoFillEnabled(newState)

    try {
      if (preferencesItemId && updateItem) {
        // Update existing item
        // useVault.updateItem merges unknown fields into item_metadata automatically.
        // We pass 'auto_fill_enabled' directly so it ends up in item_metadata, NOT nested inside it.
        await updateItem(preferencesItemId, {
          auto_fill_enabled: newState
        })
        showNotification(`Auto - Fill turned ${newState ? "ON" : "OFF"} `)
      } else if (addItem) {
        // Create new preference item
        // Use type="note" to avoid DB constraint violations.
        const newItem = await addItem({
          title: "[SYSTEM] User Preferences",
          type: "note",
          item_metadata: { auto_fill_enabled: newState, system_type: "user_preferences" }
        })
        if (newItem) {
          setPreferencesItemId(newItem.id)
          showNotification(`Auto - Fill turned ${newState ? "ON" : "OFF"} `)
        }
      }
    } catch (e) {
      console.error(e)
      showNotification("Failed to save setting", "error")
      // Revert state on error
      setAutoFillEnabled(!newState)
    }
  }

  // Handle changing backup frequency
  const handleBackupFrequencyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setBackupFrequency(e.target.value)
  }

  // Handle saving backup frequency
  const handleSaveBackupFrequency = () => {
    showNotification("Backup frequency updated successfully")
  }

  // Handle backup
  const handleBackup = () => {
    // In a real app, this would create an encrypted backup
    const backup = {
      records: records,
      timestamp: new Date().toISOString(),
    }

    // Create a blob and download it
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `securelifehub - backup - ${new Date().toISOString().split("T")[0]}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)

    showNotification("Backup created successfully")
  }

  // Handle restore
  const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = async (event) => {
      try {
        const result = event.target?.result
        if (typeof result !== 'string') return

        const backup = JSON.parse(result)
        if (backup.records && Array.isArray(backup.records)) {
          // Use bulkAddItems to restore
          if (bulkAddItems) {
            await bulkAddItems(backup.records)
            showNotification(`Backup restored: ${backup.records.length} items added`)
          } else {
            showNotification("Restore capability not available", "error")
          }
        } else {
          showNotification("Invalid backup file", "error")
        }
      } catch (error) {
        showNotification("Error restoring backup", "error")
      }
    }

    reader.readAsText(file)
    e.target.value = "" // Reset the file input
  }

  // Robust shared Sanitize logic
  const handleSanitize = async () => {
    // 1. Virtual Mock Data Cleanup (New System)
    const virtualMockKeys = [
      'all_mock_data_enabled',
      'passwords_mock_enabled',
      'passwords_mock_dismissed',
      'health_mock_enabled',
      'health_mock_dismissed',
      'subscriptions_mock_enabled',
      'subscriptions_mock_dismissed',
      'goals_mock_enabled',
      'goals_mock_dismissed',
      'tasks_mock_enabled',
      'tasks_mock_dismissed',
      'budget_mock_data_enabled',
      'hub_mock_settings'
    ];
    
    virtualMockKeys.forEach(key => localStorage.removeItem(key));
    
    // 2. Physical Database Cleanup (Legacy/Hybrid)
    const affectedModulesSet = new Set<string>();
    const mockItems = records.filter(r => {
      // Always wipe items with explicit mock tags regardless of type
      const isTagged = r.item_metadata?.mock === true || r.item_metadata?.is_mock === true || r.is_mock === true;
      
      // For everything else, use heuristic logic IF it's not a password/login
      const isSensitive = r.type === 'password' || r.type === 'login' || r.category === 'Logins';
      const isHeuristic = !isSensitive && isItemMock(r);

      if (isTagged || isHeuristic) {
        // Identify module for summary
        if (r.type === "architect-task") affectedModulesSet.add("Task Architect");
        else if (r.category === "Health Records" || r.category === "Medications" || r.item_metadata?.is_vital) affectedModulesSet.add("Health Hub");
        else if (r.category === "Goals" || r.item_metadata?.is_goal) affectedModulesSet.add("Goals & Habits");
        else if (r.category === "Subscriptions" || r.type === "subscription") affectedModulesSet.add("Subscriptions");
        else if (r.category === "Budget" || r.item_metadata?.is_budget) affectedModulesSet.add("Budget Manager");
        else if (r.type === "password" || r.type === "login") affectedModulesSet.add("Vault (Tagged Demo Only)");
        else affectedModulesSet.add(r.category || "Other Items");
        
        return true;
      }
      return false;
    });
    
    if (mockItems.length === 0) {
      window.dispatchEvent(new Event('storage'));
      toast.success("Database is clean! No mock records detected.");
      alert(`SCAN COMPLETE:\n\nWe did not find any records with the 'Mock' tag or matching common demo patterns.\n\nYour existing records appear to be real personal data, so they were spared. If you see a record you want gone, you can delete it manually or use the 'Nuclear Wipe' below if you want to clear EVERYTHING.`);
      return;
    }
    
    const affectedList = Array.from(affectedModulesSet).sort();
    if (confirm(`MASS CLEANUP: Found ${mockItems.length} demo records across these modules:\n• ${affectedList.join("\n• ")}\n\nDo you want to PERMANENTLY DELETE these mock records and keep only your real data? \n\n(IMPORTANT: This will NOT touch your real, personal passwords)`)) {
      if (!deleteItem) return;
      toast.info("Cleaning up database mock data...");
      for (const item of mockItems) {
        await deleteItem(item.id, item.type || "item", { skipRefresh: true });
      }
      window.dispatchEvent(new CustomEvent('vault-refresh'));
      window.dispatchEvent(new Event('storage'));
      toast.success(`Successfully removed ${mockItems.length} mock records. Virtual mock flags reset.`);
    } else {
      window.dispatchEvent(new Event('storage'));
      toast.success("Virtual mock data flags reset.");
    }
  }


  return (
    <div className="space-y-6 pb-20">
      {/* Header + Unified Collapse / Expand all control */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold mb-1 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400">
            ⚙️ Settings
          </h1>
          <p className="text-gray-400 text-sm">Manage dashboard layout, security, automation, and data</p>
        </div>
        <button
          type="button"
          onClick={() => handleGlobalToggleAll(!allMainSectionsExpanded)}
          className="min-h-[36px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          {allMainSectionsExpanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              <span>Collapse all</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              <span>Expand all</span>
            </>
          )}
        </button>
      </div>

      {/* Admin-Only: Supabase Egress Monitor (top of Settings for quick access) */}
      {isAdmin && isEgressAdminEmail(user?.email) && (
        <div id="settings-section-egress">
          <SettingsCard
            title="Supabase Egress (Admin)"
            icon={Database}
            color="blue"
            theme={theme}
            onOpenHelp={onOpenHelp}
            helpId="settings-data-management"
            isOpen={openMainSections.supabaseEgress}
            onToggle={() => toggleMainSection("supabaseEgress")}
          >
            <SupabaseEgressSection />
          </SettingsCard>
        </div>
      )}

      {/* Sync Status (Dev Journal, Meds, Pill Box) */}
      <div id="settings-section-sync-status">
        <SettingsCard
          title="Sync Status"
          icon={Activity}
          color="emerald"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-data-management"
          isOpen={openMainSections.syncStatus}
          onToggle={() => toggleMainSection("syncStatus")}
        >
          <SyncStatusSection userId={user?.id} />
        </SettingsCard>
      </div>

      {/* Dashboard Layout & Privacy Settings */}
      <div className="p-4 sm:p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Grid className="h-5 w-5 text-blue-400 shrink-0" />
            <div>
              <h2 className="text-base font-black text-white">Dashboard Layout &amp; Privacy</h2>
              <p className="text-xs text-gray-400">Show/hide tiles, reorder within Native or External Apps, compact mode, and privacy defaults</p>
            </div>
          </div>
          {onOpenHelp && (
            <button
              type="button"
              onClick={() => onOpenHelp("settings-dashboard-layout")}
              title="Explain Dashboard Layout & Privacy"
              aria-label="Help for Dashboard Layout & Privacy"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          )}
        </div>
        <DashboardSettingsPanel
          userId={user?.id}
          externalCollapseSignal={globalCollapseSignal}
          onGlobalToggleAll={handleGlobalToggleAll}
          onOpenHelp={onOpenHelp}
        />
      </div>

      {/* Notification */}
      {notification.show && (
        <div className={`fixed top-4 right-4 p-4 rounded-xl shadow-2xl z-50 animate-in slide-in-from-top-2 border ${notification.type === "error" ? "bg-red-950/90 border-red-500 text-red-200" : "bg-emerald-950/90 border-emerald-500 text-emerald-200"}`}>
          <div className="flex items-center gap-3">
            {notification.type === "error" ? <X className="h-5 w-5" /> : <Check className="h-5 w-5" />}
            <span className="font-bold">{notification.message}</span>
          </div>
        </div>
      )}

      {/* System, Security, Appearance & Data Sections (Unified Collapsible Style) */}
      <div className="p-4 sm:p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-3">
        {/* Account Section */}
        <SettingsCard
          title="Account"
          icon={User}
          color="blue"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-account"
          isOpen={openMainSections.account}
          onToggle={() => toggleMainSection("account")}
          badge={user?.email ? "Signed in" : undefined}
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-black/20 border border-white/5">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-400">
                  <User className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-blue-400/70 mb-1">Authenticated Account</div>
                  <div className="font-black text-xl md:text-2xl text-white">{user?.email}</div>
                  <div className="flex items-center gap-2 mt-1">
                    {user?.app_metadata?.provider === 'google' ? (
                      <span className="text-[10px] bg-white/10 text-white px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Globe className="h-2.5 w-2.5" /> Google Account
                      </span>
                    ) : (
                      <span className="text-[10px] bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Mail className="h-2.5 w-2.5" /> Email Account
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-black/20 border border-white/5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-cyan-400" /> Calendar Settings &amp; Section Mapping
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Map Google calendars to each SLH section (Health, Vehicles, Business, Bills, Budget, Goals, Tasks, Subscriptions, Travel, Fitness).
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/calendar?settings=1")}
                className="px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 hover:text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                Calendar settings
              </button>
            </div>
          </div>
        </SettingsCard>

        {/* Security Section */}
        <SettingsCard
          title="Security"
          icon={Shield}
          color="purple"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-security"
          isOpen={openMainSections.security}
          onToggle={() => toggleMainSection("security")}
          badge={twoFactorEnabled ? "2FA On" : undefined}
        >
          <div className="space-y-6">
            {/* Master Password */}
            <div className="p-4 rounded-xl bg-black/20 border border-white/5">
              <h4 className="font-bold mb-3 text-sm uppercase tracking-wider opacity-70">Master Password</h4>
              <div className="space-y-3">
                <input
                  type="password"
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  placeholder="New Password"
                  className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 outline-none focus:border-purple-500/50 transition-colors"
                />
                <input
                  type="password"
                  value={confirmMasterPassword}
                  onChange={(e) => setConfirmMasterPassword(e.target.value)}
                  placeholder="Confirm Password"
                  className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 outline-none focus:border-purple-500/50 transition-colors"
                />
                <button onClick={handleSaveMasterPassword} className="w-full py-2 bg-purple-600 hover:bg-purple-500 rounded-xl font-bold text-sm transition-colors shadow-lg shadow-purple-900/20">
                  Update Password
                </button>
              </div>
            </div>

            {/* 2FA */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
              <div>
                <div className="flex items-center gap-2">
                  <div className="font-bold">Two-Factor Auth</div>
                  <button type="button" onClick={() => onOpenHelp?.("settings-security")} className="text-purple-400 hover:text-white transform hover:scale-110 transition-all focus:outline-none">
                    <HelpCircle className="h-3 w-3" />
                  </button>
                </div>
                <div className="text-xs opacity-50">Additional layer of security</div>
              </div>
              <button onClick={handleToggle2FA} className={`relative h-8 w-14 rounded-full transition-colors ${twoFactorEnabled ? 'bg-green-500' : 'bg-gray-700'}`}>
                <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${twoFactorEnabled ? 'translate-x-6' : ''}`} />
              </button>
            </div>

            {/* Auto-lock after inactivity (per-device) */}
            <div className="p-4 rounded-xl bg-black/20 border border-white/5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-bold">Auto-lock after inactivity</div>
                  <div className="text-xs text-purple-300/90 mt-0.5">
                    Locks the screen without signing you out. Saved per device.
                  </div>
                </div>
                <select
                  aria-label="Auto-lock after inactivity"
                  value={
                    [5, 15, 30, 60, 0].includes(Number(autoLockTimeout))
                      ? Number(autoLockTimeout)
                      : 30
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    handleAutoLockChange(val)
                    localStorage.setItem("auto_lock_timeout", String(val))
                    window.dispatchEvent(new CustomEvent("autoLockTimeoutChanged", { detail: { timeout: val } }))
                    toast.success(
                      val === 0
                        ? "Auto-lock set to When I close the app"
                        : `Auto-lock set to ${val} minutes`
                    )
                  }}
                  className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-purple-500/50 transition-colors cursor-pointer"
                >
                  <option value={5}>5 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes (Default)</option>
                  <option value={60}>60 minutes</option>
                  <option value={0}>When I close the app</option>
                </select>
              </div>
              <p className="text-[11px] text-gray-400">
                Resets on touch, scroll, key press, and click; pauses while saving or syncing; does not sign you out.
              </p>
            </div>

            {/* Biometric Login */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${biometricEnabled ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-500/10 text-gray-500'}`}>
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-bold">Biometric Login</div>
                  <div className="text-[10px] opacity-70 text-blue-400 font-bold uppercase tracking-wider">Choose "This Device" 📲 when asked</div>
                </div>
              </div>
              <button
                onClick={handleToggleBiometric}
                className={`relative h-8 w-14 rounded-full transition-colors ${biometricEnabled ? 'bg-blue-500' : 'bg-gray-700'}`}
              >
                <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${biometricEnabled ? 'translate-x-6' : ''}`} />
              </button>
            </div>

            {/* Biometric Session Duration */}
            <div className="p-4 rounded-xl bg-black/20 border border-white/5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="font-bold">Biometric Session Duration</div>
                    <button
                      type="button"
                      onClick={() => setShowSessionHelp(!showSessionHelp)}
                      className="text-purple-400 hover:text-white transform hover:scale-110 transition-all focus:outline-none"
                      title="What is session duration?"
                    >
                      <HelpCircle className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="text-xs text-purple-400 font-medium mt-0.5">
                    {sessionDurationDays === 0
                      ? 'Fingerprint valid until you sign out'
                      : `Re-enter master password every ${sessionDurationDays} days`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={sessionDurationDays}
                    onChange={(e) => handleSaveSessionDuration(parseInt(e.target.value))}
                    className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-sm outline-none focus:border-purple-500/50 transition-colors"
                  >
                    <option value={7}>7 days</option>
                    <option value={30}>30 days</option>
                    <option value={60}>60 days</option>
                    <option value={90}>90 days</option>
                    <option value={180}>180 days</option>
                    <option value={365}>1 year</option>
                    <option value={0}>Never expire</option>
                  </select>
                </div>
              </div>

              {/* Inline Help Tooltip */}
              {showSessionHelp && (
                <div className="mt-2 p-4 rounded-xl bg-purple-900/20 border border-purple-500/20 space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
                  <div className="flex items-center gap-2 text-purple-400 font-bold text-xs uppercase tracking-wider">
                    <HelpCircle className="h-3.5 w-3.5" />
                    About Biometric Session Duration
                  </div>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    Your fingerprint/face login works by verifying your identity on this device, then reusing a saved secure session token. That token doesn&apos;t last forever — this setting controls <strong className="text-gray-200">how many days</strong> it stays valid before you&apos;re asked to sign in with your Master Password again.
                  </p>
                  <ul className="text-xs text-gray-500 space-y-1 list-disc list-inside">
                    <li><strong className="text-gray-300">7 days</strong> — Highest security; re-login weekly</li>
                    <li><strong className="text-gray-300">30/60/90 days</strong> — Good balance for daily use</li>
                    <li><strong className="text-gray-300">180 days / 1 year</strong> — Convenient for trusted personal devices</li>
                    <li><strong className="text-gray-300">Never expire</strong> — Fingerprint works until you manually sign out</li>
                  </ul>
                  <p className="text-[10px] text-gray-600">
                    💡 Tip: After changing this, sign in once with your Master Password to restart the timer.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${getUserLocalItem(user?.id, 'remember_master_pass') === 'true' ? 'bg-amber-500/20 text-amber-400' : 'bg-gray-500/10 text-gray-500'}`}>
                  <Save className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <div className="font-bold">Remember Master Password</div>
                    <button type="button" onClick={() => onOpenHelp?.("settings-security")} className="text-amber-400 hover:text-white transform hover:scale-110 transition-all focus:outline-none">
                      <HelpCircle className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="text-[10px] opacity-70 text-amber-400 font-bold uppercase tracking-wider">For External Testing Only (Per-User)</div>
                </div>
              </div>
              <button
                onClick={() => {
                  const isEnabled = getUserLocalItem(user?.id, 'remember_master_pass') === 'true';
                  if (!isEnabled) {
                    const pass = prompt("Enter Master Password to save:");
                    if (pass) {
                      setUserLocalItem(user?.id, 'saved_master_pass', btoa(pass));
                      setUserLocalItem(user?.id, 'remember_master_pass', 'true');
                      toast.success("Master password saved on this device (for testing)");
                    }
                  } else {
                    removeUserLocalItem(user?.id, 'saved_master_pass');
                    setUserLocalItem(user?.id, 'remember_master_pass', 'false');
                    toast.info("Master password removed from local storage");
                  }
                  window.dispatchEvent(new Event('storage'));
                }}
                className={`relative h-8 w-14 rounded-full transition-colors ${getUserLocalItem(user?.id, 'remember_master_pass') === 'true' ? 'bg-amber-500' : 'bg-gray-700'}`}
              >
                <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${getUserLocalItem(user?.id, 'remember_master_pass') === 'true' ? 'translate-x-6' : ''}`} />
              </button>
            </div>
          </div>
        </SettingsCard>

        {/* Automation Section */}
        <SettingsCard
          title="Automation"
          icon={Clock}
          color="blue"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-automation"
          isOpen={openMainSections.automation}
          onToggle={() => toggleMainSection("automation")}
        >
          <div className="space-y-6">
            {/* Optional Add-on: Bank Import (Budget Manager) — OFF by default for every user */}
            {canAccessBankImport && (
              <div className="p-4 rounded-xl bg-black/20 border border-white/5 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-bold text-sm text-white">Bank import (Budget Manager)</div>
                  <p className="text-[11px] text-gray-400">
                    Optional add-on (OFF by default). Enables CSV &amp; QFX/OFX bank file imports, duplicate protection, undo batches, and Social Security Deposit Log detection inside Budget Manager.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bankImportOn}
                  onClick={() => {
                    if (!user?.id) return
                    const next = !bankImportOn
                    setBankImportOn(next)
                    setBankImportEnabled(user.id, next)
                    toast.success(next ? "Bank import enabled in Budget Manager" : "Bank import disabled")
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    bankImportOn ? "bg-emerald-600" : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      bankImportOn ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Auto-Lock */}
            <div className="p-4 rounded-xl bg-black/20 border border-white/5">
              <h4 className="font-bold mb-3 text-sm uppercase tracking-wider opacity-70">Auto-Lock Timer</h4>
              <div className="space-y-3">
                <select
                  value={isCustomTimer ? "custom" : autoLockTimeout}
                  onChange={(e) => {
                    const valStr = e.target.value;
                    if (valStr === "custom") {
                      setIsCustomTimer(true);
                      return;
                    }
                    setIsCustomTimer(false);
                    const val = parseFloat(valStr);
                    handleAutoLockChange(val);
                    // Immediate auto-save
                    localStorage.setItem("auto_lock_timeout", val.toString());
                    window.dispatchEvent(new CustomEvent('autoLockTimeoutChanged', { detail: { timeout: val } }));
                    toast.success(`Auto-lock timeout set to ${val === 0 ? 'Disabled' : (val < 1 ? Math.round(val * 60) + ' Seconds' : val + ' Minutes')}`);
                  }}
                  className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 outline-none focus:border-blue-500/50 transition-colors"
                >
                  <option value={0.0833}>Test (5 Seconds)</option>
                  <option value={5}>5 Minutes</option>
                  <option value={15}>15 Minutes</option>
                  <option value={30}>30 Minutes</option>
                  <option value={60}>1 Hour</option>
                  <option value={0}>Disabled</option>
                  <option value="custom">Custom Timer...</option>
                </select>

                {isCustomTimer && (
                  <div className="flex gap-2 animate-in fade-in slide-in-from-top-2">
                    <input 
                      type="number"
                      placeholder="Minutes (e.g. 120)"
                      value={customTimerValue}
                      onChange={(e) => setCustomTimerValue(e.target.value)}
                      className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-2 outline-none focus:border-blue-500/50 transition-colors text-sm"
                    />
                    <button
                      onClick={() => {
                        const val = parseFloat(customTimerValue);
                        if (isNaN(val) || val < 0) return toast.error("Please enter a valid number");
                        handleAutoLockChange(val);
                        localStorage.setItem("auto_lock_timeout", val.toString());
                        window.dispatchEvent(new CustomEvent('autoLockTimeoutChanged', { detail: { timeout: val } }));
                        toast.success(`Custom auto-lock set to ${val} Minutes`);
                        setIsCustomTimer(false);
                      }}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
                    >
                      Set
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Startup Page Selection - Accordion Grid View */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400">
                  <Grid className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-black text-sm uppercase tracking-widest">Startup View Configuration</h4>
                    <button type="button" onClick={() => onOpenHelp?.("settings-automation")} className="text-blue-400 hover:text-white transform hover:scale-110 transition-all focus:outline-none">
                      <HelpCircle className="h-3 w-3" />
                    </button>
                    <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/35 text-[10px] font-bold text-blue-300">
                      Current: {(startupPage || "dashboard") === "dashboard" ? "Dashboard" : (DASHBOARD_TILE_LABELS as Record<string, string>)[startupPage || ""] || startupPage}
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-500">Choose your landing page after login or when opening the app.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { id: "dashboard", title: "Dashboard", color: "blue", items: [{ id: "dashboard", label: "Dashboard", mergedChildrenLabels: [] as string[] }] },
                  { id: "core-apps", title: `Core Apps (${DASHBOARD_CORE_APPS.length})`, color: "blue", items: DASHBOARD_CORE_APPS },
                  { id: "quick-tools", title: `Quick Tools (${DASHBOARD_QUICK_TOOLS.length})`, color: "emerald", items: DASHBOARD_QUICK_TOOLS },
                ].map((section) => {
                  const isSectionActive = section.items.some((i) => i.id === (startupPage || "dashboard"));
                  const activeItemName = section.items.find((i) => i.id === (startupPage || "dashboard"))?.label;

                  return (
                    <div 
                      key={section.id} 
                      className={`overflow-hidden rounded-2xl border transition-all duration-300 ${
                        isSectionActive 
                          ? `border-${section.color}-500/30 bg-${section.color}-500/5 ring-1 ring-${section.color}-500/20 shadow-lg shadow-${section.color}-900/10` 
                          : 'border-white/5 bg-black/20 hover:border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (section.items.length === 1) {
                            const onlyItem = section.items[0]
                            setStartupPage?.(onlyItem.id)
                            localStorage.setItem("hub_startup_page", onlyItem.id)
                            toast.success(`Startup view set to ${onlyItem.label}`, {
                              icon: <Check className={`h-4 w-4 text-${section.color}-400`} />,
                            })
                            return
                          }
                          setExpandedSections(prev => ({
                            ...prev,
                            [section.id]: !prev[section.id]
                          }))
                        }}
                        className="w-full flex flex-col p-3 text-left transition-colors hover:bg-white/5 group cursor-pointer"
                      >
                        <div className="flex items-center justify-between pointer-events-none">
                          <div className="flex items-center gap-2 min-w-0">
                            <ModuleIcon id={section.items[0]?.id || section.id} size={18} />
                            <span className={`text-[9px] font-black uppercase tracking-widest truncate text-${section.color}-400`}>
                              {section.title}
                            </span>
                          </div>
                          {section.items.length === 1 ? (
                            isSectionActive ? <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> : null
                          ) : (
                            <ChevronDown className={`h-3 w-3 text-gray-600 transition-transform duration-300 ${expandedSections[section.id] ? 'rotate-180' : ''}`} />
                          )}
                        </div>
                        
                        {isSectionActive && (
                          <div className="mt-2.5 flex items-center gap-1.5 animate-in fade-in">
                            <div className="h-1 w-1 rounded-full bg-blue-500 animate-pulse" />
                            <span className="text-[10px] font-bold text-gray-200 break-words">{activeItemName}</span>
                          </div>
                        )}
                      </button>

                      {expandedSections[section.id] && (
                        <div className="p-2 pt-0 space-y-1 bg-black/20 border-t border-white/5 animate-in fade-in slide-in-from-top-1 duration-200 max-h-72 overflow-y-auto">
                        {section.items.map(item => {
                          const isActive = (startupPage || "dashboard") === item.id;
                          return (
                            <button
                              key={item.id}
                              onClick={() => {
                                setStartupPage?.(item.id);
                                localStorage.setItem("hub_startup_page", item.id);
                                toast.success(`Startup view set to ${item.label}`, {
                                  icon: <Check className={`h-4 w-4 text-${section.color}-400`} />
                                });
                              }}
                              className={`w-full flex items-center gap-2 p-2 rounded-xl transition-all cursor-pointer ${
                                isActive 
                                  ? `bg-${section.color}-600 text-white shadow-md` 
                                  : 'hover:bg-white/10 text-gray-500 hover:text-gray-300'
                              }`}
                            >
                              <ModuleIcon id={item.id} size={16} badge={false} dimmed={!isActive} />
                              <span className="text-[10px] font-bold truncate">{item.label}</span>
                            </button>
                          );
                        })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Auto-Fill */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
              <div>
                <div className="flex items-center gap-2">
                  <div className="font-bold">Auto-Fill</div>
                </div>
                <div className={`text-xs ${autoFillEnabled ? 'text-blue-400' : 'text-gray-500'}`}>
                  {autoFillEnabled ? "Extension Access Enabled" : "Manual Copy/Paste Only"}
                </div>
              </div>
              <button onClick={handleToggleAutoFill} className={`relative h-8 w-14 rounded-full transition-colors ${autoFillEnabled ? 'bg-blue-500' : 'bg-gray-700'}`}>
                <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${autoFillEnabled ? 'translate-x-6' : ''}`} />
              </button>
            </div>
            {/* Full Screen Mode */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
              <div>
                <div className="font-bold">Full Screen Mode</div>
                <div className={`text-xs ${isFullscreen ? 'text-blue-400' : 'text-gray-500'}`}>
                  {isFullscreen ? "Immersive View Active" : "Standard Layout"}
                </div>
              </div>
              <button 
                onClick={() => {
                  const newState = !isFullscreen;
                  setIsFullscreen?.(newState);
                  
                  // Hardware-level fullscreen
                  if (newState) {
                    if (document.documentElement.requestFullscreen) {
                      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
                    } else if ((document.documentElement as any).webkitRequestFullscreen) {
                      (document.documentElement as any).webkitRequestFullscreen({ navigationUI: 'hide' });
                    } else if ((document.documentElement as any).msRequestFullscreen) {
                      (document.documentElement as any).msRequestFullscreen({ navigationUI: 'hide' });
                    }
                  } else {
                    if (document.fullscreenElement && document.exitFullscreen) {
                      document.exitFullscreen().catch(() => {});
                    } else if ((document as any).webkitExitFullscreen) {
                      (document as any).webkitExitFullscreen();
                    } else if ((document as any).msExitFullscreen) {
                      (document as any).msExitFullscreen();
                    }
                  }
                }} 
                className={`flex items-center justify-center p-2 rounded-xl transition-all ${isFullscreen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'bg-gray-700 text-gray-300'}`}
                title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
              >
                {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </SettingsCard>

        {/* Appearance Section */}
        <SettingsCard
          title="Appearance"
          icon={Sun}
          color="amber"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-appearance"
          isOpen={openMainSections.appearance}
          onToggle={() => toggleMainSection("appearance")}
        >
          <div className="space-y-6">
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
              <div>
                <div className="font-bold">Dark Mode</div>
                <div className="text-xs opacity-50">Switch between light and dark themes</div>
              </div>
              <button 
                onClick={globalToggleTheme} 
                className={`relative h-8 w-14 rounded-full transition-colors ${currentTheme === 'dark' ? 'bg-blue-600' : 'bg-gray-400'}`}
              >
                <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${currentTheme === 'dark' ? 'translate-x-6' : ''} flex items-center justify-center`}>
                   {currentTheme === 'light' ? <Sun className="h-3 w-3 text-amber-500" /> : <Moon className="h-3 w-3 text-blue-600" />}
                </div>
              </button>
            </div>

            <ScrollToTopPreferenceRow />

            <LogoTapActionRow />
            
            <div className={`h-px w-full ${currentTheme === 'light' ? 'bg-gray-100' : 'bg-white/5'}`} />

            {/* Recents Management */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="font-bold">Recent History Management</div>
                    {onOpenHelp && (
                      <button
                        type="button"
                        onClick={() => onOpenHelp("settings-recents")}
                        title="Explain Recent History Management"
                        aria-label="Help for Recent History Management"
                        className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mt-1">Manage individual items in your activity feed</div>
                </div>
              </div>

              <div className={`max-h-60 overflow-y-auto pr-2 custom-scrollbar space-y-2 rounded-2xl p-2 ${currentTheme === 'light' ? 'bg-gray-50' : 'bg-black/40 border border-white/5'}`}>
                {records
                  .filter(r => {
                      if (!r.updatedAt && !r.updated_at) return false;
                      const resetDate = localStorage.getItem('hub_recents_reset_date');
                      const updateDate = new Date(r.updatedAt || r.updated_at);
                      if (resetDate && updateDate < new Date(resetDate)) return false;
                      
                      const hiddenIds = JSON.parse(localStorage.getItem('hub_hidden_recent_ids') || '[]');
                      if (hiddenIds.includes(r.id)) return false;
                      
                      return true;
                  })
                  .sort((a,b) => new Date(b.updatedAt || b.updated_at).getTime() - new Date(a.updatedAt || a.updated_at).getTime())
                  .slice(0, 15)
                  .map(item => (
                    <div key={item.id} className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 transition-all group">
                       <div className="flex items-center gap-3 min-w-0">
                          <div className="p-1.5 rounded-lg bg-black/20 text-gray-500">
                             <RotateCcw className="h-3 w-3" />
                          </div>
                          <div className="truncate">
                             <div className="text-xs font-bold text-gray-200 truncate">{item.title || item.name || "Untitled"}</div>
                             <div className="text-[9px] text-gray-500 uppercase tracking-tighter">{item.category || "General"}</div>
                          </div>
                       </div>
                       <button 
                         onClick={() => {
                            const hiddenIds = JSON.parse(localStorage.getItem('hub_hidden_recent_ids') || '[]');
                            localStorage.setItem('hub_hidden_recent_ids', JSON.stringify([...hiddenIds, item.id]));
                            window.dispatchEvent(new Event('storage'));
                            toast.success("Item removed from recents");
                         }}
                         className="p-2 text-gray-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                         title="Remove from recents"
                       >
                         <Trash className="h-3.5 w-3.5" />
                       </button>
                    </div>
                  ))
                }
                {[...records].filter(r => {
                    if (!r.updatedAt && !r.updated_at) return false;
                    const resetDate = localStorage.getItem('hub_recents_reset_date');
                    const updateDate = new Date(r.updatedAt || r.updated_at);
                    if (resetDate && updateDate < new Date(resetDate)) return false;
                    const hiddenIds = JSON.parse(localStorage.getItem('hub_hidden_recent_ids') || '[]');
                    return !hiddenIds.includes(r.id);
                }).length === 0 && (
                  <div className="text-center py-8">
                     <p className="text-[10px] text-gray-500 font-bold uppercase">No recent activity to manage</p>
                  </div>
                )}
              </div>
              
              <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="font-bold">Reset Recent Items</div>
                  </div>
                  <div className="text-xs text-blue-400 font-medium">Reset 'Recents' folder history to start fresh from now</div>
                </div>
                <button 
                  onClick={() => {
                    if (confirm("Reset recent items history? New items from this point forward will show in Recents.")) {
                      localStorage.setItem('hub_recents_reset_date', new Date().toISOString());
                      localStorage.removeItem('hub_hidden_recent_ids');
                      toast.success("Recents history reset");
                    }
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${currentTheme === 'light' ? 'bg-gray-100 text-gray-700 hover:bg-gray-200' : 'bg-white/5 text-gray-300 hover:bg-white/10'}`}
                >
                  <RotateCcw className="h-4 w-4" /> Reset
                </button>
              </div>
            </div>
          </div>
        </SettingsCard>

        {/* Personal Module PIN Locks & Demo Data */}
        <SettingsCard
          title="Module PIN Locks & Demo Data"
          icon={Lock}
          color="emerald"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-access"
          isOpen={openMainSections.moduleAccess}
          onToggle={() => toggleMainSection("moduleAccess")}
        >
          <div className="flex items-center gap-2 mb-3">
            <p className="text-xs text-slate-400">
              Your personal 4-digit PIN locks and demo-data toggles for apps you have access to. (Admin App Access Control determines which apps a user can open.)
            </p>
          </div>
          <ModuleAccessSettings
            theme={theme || "dark"}
            records={records}
            deleteItem={deleteItem}
            bulkAddItems={bulkAddItems}
            externalCollapseSignal={globalCollapseSignal}
          />
        </SettingsCard>

        {/* Combined Data Management Section */}
        <SettingsCard
          title="Data Management"
          icon={Database}
          color="cyan"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-data"
          isOpen={openMainSections.dataManagement}
          onToggle={() => toggleMainSection("dataManagement")}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2 p-1.5 rounded-lg bg-blue-500/10 w-fit">
                <Download className="h-4 w-4 text-blue-400" />
                <h4 className="text-[10px] font-black uppercase tracking-widest text-blue-400">Backup & Restore</h4>
              </div>
              <BackupRecovery
                records={records}
                addItem={addItem}
                deleteItem={deleteItem}
                bulkAddItems={bulkAddItems}
                theme={theme || "dark"}
                onOpenHelp={onOpenHelp}
              />
            </div>
            <div className="space-y-4 md:border-l border-white/5 md:pl-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2 p-1.5 rounded-lg bg-pink-500/10 w-fit">
                  <Upload className="h-4 w-4 text-pink-400" />
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-pink-400">Export Vault</h4>
                </div>
                <ExportData
                  records={records}
                  theme={theme || "dark"}
                  bulkAddItems={bulkAddItems}
                  deleteItem={deleteItem}
                />
              </div>
              
              <div className="pt-6 border-t border-white/5 mt-auto flex flex-col gap-3">
                <button 
                  onClick={handleSanitize}
                  className="w-full py-4 px-6 bg-yellow-500/10 hover:bg-yellow-500/20 text-yellow-500 border border-yellow-500/20 rounded-2xl flex items-center justify-center gap-3 transition-all font-black uppercase tracking-widest text-[10px]"
                >
                  <Database className="h-4 w-4" /> Sanitize Vault (Wipe Mocks)
                </button>
                <button 
                  onClick={() => window.dispatchEvent(new CustomEvent('trigger-mock-fill'))}
                  className="w-full py-4 px-6 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 border border-indigo-500/20 rounded-2xl flex items-center justify-center gap-3 transition-all font-black uppercase tracking-widest text-[10px]"
                >
                  <Plus className="h-4 w-4" /> Fill Missing Demo Data
                </button>
              </div>
            </div>
          </div>
        </SettingsCard>
        {/* Chrome Extension Section */}
        <SettingsCard
          title="Chrome Extension"
          icon={Globe}
          color="blue"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="chrome-extension"
          isOpen={openMainSections.chromeExtension}
          onToggle={() => toggleMainSection("chromeExtension")}
          badge="v2.4.0"
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              Install the SecureLifeHub Chrome Extension on any desktop computer for click-to-fill logins, checkout-ready Financial Cards, A–Z Vault browsing, and one-click sign-in handoff.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={downloadingExtension}
                onClick={handleDownloadExtension}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-blue-600/20"
              >
                <Download className="h-4 w-4" />
                {downloadingExtension ? "Preparing ZIP..." : "Download Extension (ZIP)"}
              </button>
              {onOpenHelp && (
                <button
                  type="button"
                  onClick={() => onOpenHelp("chrome-extension")}
                  className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4 text-blue-400" />
                  Install &amp; Update Guide
                </button>
              )}
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-100">Sign in the extension automatically when I sign in on the website</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Uses a single-use, short-lived server token on this exact site origin only. No password or refresh token is shared.</div>
                </div>
                <input
                  type="checkbox"
                  checked={extAutoSignIn}
                  onChange={(e) => handleToggleExtAutoSignIn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-blue-500 cursor-pointer shrink-0"
                />
              </label>
              <label className="flex items-start justify-between gap-3 cursor-pointer pt-2.5 border-t border-white/5">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-100">When I sign out of the website, also lock the extension</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Optional extra security when you sign out of the web app (off by default).</div>
                </div>
                <input
                  type="checkbox"
                  checked={extSignOutLocks}
                  onChange={(e) => handleToggleExtSignOutLocks(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-blue-500 cursor-pointer shrink-0"
                />
              </label>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10 text-[11px] text-slate-400 space-y-1">
              <div>• <strong className="text-slate-200">Authenticated download only:</strong> Served through an authenticated server route — never exposed as a public file, and contains zero secrets or service keys.</div>
              <div>• <strong className="text-slate-200">Quick steps:</strong> Unzip → open <code>chrome://extensions</code> → turn ON Developer mode → <strong>Load unpacked</strong> → pick the folder → Pin &amp; sign in.</div>
            </div>
          </div>
        </SettingsCard>

        {/* Sticky Notes Button Section */}
        <SettingsCard
          title="Sticky Notes button"
          icon={StickyNote}
          color="amber"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="sticky-notes"
          isOpen={openMainSections.stickyButton}
          onToggle={() => toggleMainSection("stickyButton")}
        >
          {(() => {
            const devPrefs = stickyBtnPrefs[stickyBtnDeviceTab]
            const corners: { id: StickyButtonCorner; label: string }[] = [
              { id: "top-left", label: "Top Left" },
              { id: "top-right", label: "Top Right" },
              { id: "bottom-left", label: "Bottom Left" },
              { id: "bottom-right", label: "Bottom Right" },
            ]
            return (
              <div className="space-y-4">
                <p className="text-xs text-slate-300 leading-relaxed">
                  Control the floating Sticky Notes popup button separately for Desktop and Mobile. You can also drag the button anywhere on screen—it automatically snaps clear of Back-to-Top, bottom bars, and the Vault A–Z ruler. Hiding the button never affects your notes or the full Sticky Notes app.
                </p>

                {/* Desktop / Mobile profile switcher */}
                <div className="inline-flex rounded-xl bg-slate-950 border border-white/10 p-1 gap-1">
                  {(["desktop", "mobile"] as StickyButtonDevice[]).map((dev) => (
                    <button
                      key={dev}
                      type="button"
                      onClick={() => setStickyBtnDeviceTab(dev)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors cursor-pointer ${
                        stickyBtnDeviceTab === dev
                          ? "bg-amber-400 text-zinc-950"
                          : "text-slate-300 hover:bg-white/5"
                      }`}
                    >
                      {dev}
                    </button>
                  ))}
                </div>

                {/* Show / Hide switch */}
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-100">
                      Show Sticky Notes button ({stickyBtnDeviceTab})
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Hiding it only removes the floating button; your notes and full Sticky Notes app remain unchanged.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label={`Show Sticky Notes button on ${stickyBtnDeviceTab}`}
                    checked={devPrefs.visible}
                    onChange={(e) => {
                      updateStickyBtnDevice(stickyBtnDeviceTab, { visible: e.target.checked })
                      toast.success(
                        e.target.checked
                          ? `Sticky Notes button shown on ${stickyBtnDeviceTab}`
                          : `Sticky Notes button hidden on ${stickyBtnDeviceTab}`
                      )
                    }}
                    className="h-4 w-4 accent-amber-400 cursor-pointer shrink-0"
                  />
                </div>

                {/* 4-corner position buttons (choosing a corner clears any dragged position) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200">Corner position ({stickyBtnDeviceTab})</span>
                    {devPrefs.customPos && (
                      <span className="text-[11px] text-amber-300 font-semibold">
                        Custom dragged position active
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {corners.map((c) => {
                      const isActive = !devPrefs.customPos && devPrefs.corner === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            updateStickyBtnDevice(stickyBtnDeviceTab, { corner: c.id, customPos: null })
                            toast.success(`Sticky Notes button moved to ${c.label} (${stickyBtnDeviceTab})`)
                          }}
                          className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                            isActive
                              ? "bg-amber-400/20 border-amber-400 text-amber-200"
                              : "bg-slate-950/60 border-white/10 text-slate-300 hover:bg-white/10"
                          }`}
                        >
                          {isActive ? "✓ " : ""}
                          {c.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Reset to default */}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => resetStickyBtnDevice(stickyBtnDeviceTab)}
                    className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
                    Reset to default
                  </button>
                </div>
              </div>
            )
          })()}
        </SettingsCard>

        {/* Admin-Only: App Access Control */}
        {isAdmin && (
          <SettingsCard
            title="App Access Control (Admin)"
            icon={Shield}
            color="amber"
            theme={theme}
            onOpenHelp={onOpenHelp}
            helpId="settings-app-access-control"
            isOpen={openMainSections.adminAppAccess}
            onToggle={() => toggleMainSection("adminAppAccess")}
          >
            <AdminAppAccessControl isOpen={openMainSections.adminAppAccess} />
          </SettingsCard>
        )}
        {/* Advanced & Danger Zone */}
        <SettingsCard
          title="Danger Zone"
          icon={AlertCircle}
          color="red"
          theme={theme}
          onOpenHelp={onOpenHelp}
          helpId="settings-danger-zone"
          isOpen={openMainSections.dangerZone}
          onToggle={() => toggleMainSection("dangerZone")}
          badge={isDangerZoneUnlocked ? "Unlocked" : "PIN Locked"}
        >
          {!isDangerZoneUnlocked ? (
            <div className="text-center py-12">
              <div className="h-20 w-20 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-red-500/20">
                <Lock className="h-10 w-10 text-red-500 animate-pulse" />
              </div>
              <h3 className="text-2xl font-black mb-4 uppercase tracking-tighter">Restricted Security Area</h3>
              <p className="text-gray-500 mb-8 max-w-md mx-auto">This area contains destructive actions that cannot be undone. Please proceed with extreme caution.</p>
              
              {/* Initial PIN Hint */}
              <div className="mb-6 animate-pulse">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-red-500/60 bg-red-500/5 py-2 px-4 rounded-full border border-red-500/10 inline-block">
                  Initial PIN Unlock: <span className="text-white">1234</span>
                </p>
              </div>

              <div className="flex justify-center gap-4 mb-8">
                <button
                  onClick={() => setShowPinScreen(true)}
                  className="bg-red-500 hover:bg-red-400 text-white px-10 py-4 rounded-2xl font-black transition-all shadow-xl shadow-red-900/40 uppercase tracking-widest text-sm active:scale-95"
                >
                  Unlock Danger Zone
                </button>
                <button
                  type="button"
                  onClick={() => onOpenHelp?.("settings-danger-zone")}
                  className="p-4 rounded-2xl bg-white/5 border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition-all"
                  title="Explain Danger Zone"
                >
                  <HelpCircle className="h-6 w-6" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-500">
              {/* Individual Page Wipe Section */}
              <div className="space-y-6">
                 <div className="flex items-center justify-between border-b border-red-500/20 pb-4">
                   <div className="flex items-center gap-3">
                     <Trash className="h-6 w-6 text-red-500" />
                     <div>
                       <h4 className="text-xl font-black uppercase tracking-tighter">Individual Page Wipe</h4>
                       <p className="text-xs text-gray-500">Delete all records for a specific section without affecting other data.</p>
                     </div>
                   </div>
                   {selectedWipeIds.length > 0 && (
                     <div className="flex items-center gap-4 animate-in fade-in slide-in-from-right-4">
                       <div className="text-right">
                         <div className="text-xs font-black text-red-400 uppercase tracking-widest">{selectedWipeIds.length} Categories Selected</div>
                         <button 
                           onClick={() => setSelectedWipeIds([])}
                           className="text-[10px] text-gray-500 hover:text-white uppercase font-bold"
                         >
                           Clear Selection
                         </button>
                       </div>
                       <button
                         disabled={isBulkDeleting}
                         onClick={async () => {
                           if (confirm(`⚠️ MASS WIPE: Are you sure you want to delete ALL data in ${selectedWipeIds.length} selected categories? This cannot be undone.`)) {
                             setIsBulkDeleting(true);
                             showNotification(`Initializing bulk wipe...`, "error");
                             
                             try {
                               for (const id of selectedWipeIds) {
                                 const targets = records.filter((r: any) =>
                                   getRecordsForItem(id, [r]).length > 0
                                 );
                                 for (const r of targets) {
                                   await deleteItem(r.id, r.type || "item", { skipRefresh: true });
                                 }
                               }
                               window.dispatchEvent(new CustomEvent('vault-refresh'));
                               toast.success(`Bulk wipe complete.`);
                               setSelectedWipeIds([]);
                             } catch (e) {
                               console.error(e);
                               toast.error("Bulk wipe failed mid-process.");
                             } finally {
                               setIsBulkDeleting(false);
                             }
                           }
                         }}
                         className="px-6 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl font-black uppercase tracking-widest text-xs shadow-lg shadow-red-900/40 transition-all flex items-center gap-2"
                       >
                         {isBulkDeleting ? <RotateCcw className="h-3 w-3 animate-spin" /> : <Trash className="h-3 w-3" />}
                         Wipe Selected
                       </button>
                     </div>
                   )}
                 </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { id: "core-apps", title: `Core Apps (${DASHBOARD_CORE_APPS.length})`, color: "blue", items: DASHBOARD_CORE_APPS },
                    { id: "quick-tools", title: `Quick Tools (${DASHBOARD_QUICK_TOOLS.length})`, color: "emerald", items: DASHBOARD_QUICK_TOOLS },
                  ].map(section => (
                    <div key={section.id} className="p-4 rounded-2xl bg-black/40 border border-white/5 space-y-3">
                      <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/5">
                        <div className={`p-1.5 rounded-lg bg-${section.color}-500/20 text-${section.color}-400`}>
                          <ModuleIcon id={section.items[0]?.id || "passwords"} size={16} />
                        </div>
                        <h5 className="font-bold text-sm uppercase tracking-wider">{section.title}</h5>
                      </div>
                      <div className="space-y-2">
                        {section.items.map(item => {
                          const id = item.id;
                          const isExternalTable = [
                            "secure-database",
                            "type-gdft",
                            "contacts",
                            "todo",
                            "calendar",
                            "type-app-dev-journal",
                            "type-ag-tracker",
                          ].includes(id);
                          const targets = isExternalTable ? [] : getRecordsForItem(id, records);
                          const count = targets.length;
                          const displayLabel = item.label;
                          const isSelected = selectedWipeIds.includes(item.id);

                          return (
                             <div
                               key={item.id}
                               className={`relative group rounded-xl border transition-all ${
                                 isSelected
                                   ? 'border-red-500 bg-red-500/10 shadow-lg shadow-red-900/20'
                                   : 'border-red-500/10 bg-red-500/5 hover:bg-red-500/15'
                               }`}
                             >
                               <div className="absolute top-2 right-2 flex items-center gap-1.5">
                                 <input
                                   type="checkbox"
                                   disabled={isExternalTable}
                                   checked={isSelected}
                                   onChange={() => {
                                     setSelectedWipeIds(prev =>
                                       prev.includes(item.id)
                                         ? prev.filter(i => i !== item.id)
                                         : [...prev, item.id]
                                     )
                                   }}
                                   className="h-3.5 w-3.5 rounded border-red-500/30 bg-black/40 text-red-600 focus:ring-red-500/50 cursor-pointer disabled:opacity-30"
                                 />
                               </div>

                               <button
                                 disabled={isBulkDeleting || isExternalTable}
                                 onClick={async () => {
                                   if (isSelected) {
                                     setSelectedWipeIds(prev => prev.filter(i => i !== item.id));
                                     return;
                                   }
                                   if (count === 0) {
                                     toast.error(`No Vault records found for ${displayLabel}`);
                                     return;
                                   }
                                   if (confirm(`⚠️ CRITICAL: Are you sure you want to delete ALL ${count} items in "${displayLabel}"? This action is permanent and cannot be undone.`)) {
                                     if (!deleteItem) return;
                                     showNotification(`Wiping ${count} items...`, "error");
                                     try {
                                       for (const r of targets) {
                                         await deleteItem(r.id, r.type || "item", { skipRefresh: true });
                                       }
                                       window.dispatchEvent(new CustomEvent('vault-refresh'));
                                       toast.success(`Successfully deleted all ${displayLabel} data.`);
                                     } catch (e) {
                                       console.error(e);
                                       toast.error("Failed to complete wipe.");
                                     }
                                   }
                                 }}
                                 className="w-full h-full flex items-center justify-between p-3 transition-all text-left disabled:opacity-50"
                               >
                                 <div className="text-left min-w-0 pr-5">
                                   <div className={`text-xs font-bold transition-colors ${isSelected ? 'text-white' : 'text-red-400 group-hover:text-red-300'}`}>
                                     {isExternalTable ? displayLabel : `Wipe ${displayLabel}`}
                                   </div>
                                   <div className={`text-[10px] transition-opacity ${isSelected ? 'opacity-70' : 'opacity-50'}`}>
                                     {isExternalTable
                                       ? "Managed inside app (not stored in Vault)"
                                       : `${count} items recorded${item.mergedChildrenLabels.length ? ` (incl. ${item.mergedChildrenLabels.join(", ")})` : ""}`}
                                   </div>
                                 </div>
                                 {!isSelected && !isExternalTable && (
                                   <Trash className="h-4 w-4 text-red-500 opacity-30 group-hover:opacity-100 shrink-0" />
                                 )}
                               </button>
                             </div>
                           );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="h-px bg-red-500/20 my-8" />

              {/* Master Actions Section */}
              <div className="space-y-6">
                <div className="flex items-center gap-3 border-b border-red-500/20 pb-4">
                  <Lock className="h-6 w-6 text-red-500" />
                  <div>
                    <h4 className="text-xl font-black uppercase tracking-tighter">Master Actions</h4>
                    <p className="text-xs text-gray-500">Global operations across the entire vault.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button
                    onClick={async () => {
                      if (confirm("MASTER ERASE: Delete ALL PASSWORDS and logins?")) {
                        if (!deleteItem) return;
                        const pws = records.filter(r => r.type === "password" || r.type === "login")
                        if (pws.length === 0) return toast.info("No passwords found.");
                        if (confirm(`You are about to erase ${pws.length} passwords. This cannot be undone!`)) {
                          for (const r of pws) await deleteItem(r.id, "item", { skipRefresh: true })
                          window.dispatchEvent(new CustomEvent('vault-refresh'))
                          toast.success("All passwords erased.");
                        }
                      }
                    }}
                    className="w-full py-5 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-black flex items-center justify-center gap-3 shadow-xl shadow-red-900/40 transition-all uppercase tracking-widest text-xs"
                  >
                    <Lock className="h-5 w-5" /> Erase All Passwords
                  </button>

                  <button
                    onClick={async () => {
                      if (confirm("CRITICAL: Delete ALL folders? This will move all items to the root.")) {
                        if (!deleteItem) return;
                        const vaultFolders = records.filter(r => r.type === "folder")
                        if (vaultFolders.length === 0) return toast.info("No folders found.");
                        for (const r of vaultFolders) await deleteItem(r.id, "folder", { skipRefresh: true })
                        window.dispatchEvent(new CustomEvent('vault-refresh'))
                        toast.success("All folders removed.");
                      }
                    }}
                    className="w-full py-5 bg-orange-600 hover:bg-orange-700 text-white rounded-2xl font-black flex items-center justify-center gap-3 shadow-xl shadow-orange-900/40 transition-all uppercase tracking-widest text-xs"
                  >
                    <FolderTree className="h-5 w-5" /> Remove All Folders
                  </button>

                  <button
                    onClick={() => {
                      if (confirm("MASTER RESET: Clear all module PIN locks? This will unlock Health, Diary, and all other sections.")) {
                        localStorage.removeItem("hub_security_settings");
                        window.dispatchEvent(new CustomEvent('vault-refresh'));
                        toast.success("Security settings reset.");
                        setTimeout(() => window.location.reload(), 1000);
                      }
                    }}
                    className="w-full py-5 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-2xl font-black flex items-center justify-center gap-3 transition-all uppercase tracking-widest text-xs"
                  >
                    <Unlock className="h-5 w-5" /> Reset Module Pins
                  </button>

                  <button
                    onClick={handleSanitize}
                    className="w-full py-5 bg-yellow-600/20 hover:bg-yellow-600/30 border border-yellow-600/50 text-yellow-500 rounded-2xl font-black flex items-center justify-center gap-3 transition-all uppercase tracking-widest text-xs"
                  >
                    <div className="flex flex-col items-center gap-1">
                      <div className="flex items-center gap-2">
                         <Database className="h-4 w-4" /> Sanitize Vault (Wipe Mocks)
                      </div>
                      <span className="text-[8px] opacity-60 normal-case font-medium">Reset Virtual Mocks & Clean DB</span>
                    </div>
                  </button>

                  <button
                    onClick={async () => {
                      if (confirm("⚠️ NUCLEAR OPTION: Delete EVERY SINGLE PIECE of data in this vault (including folders and passwords)?")) {
                        if (confirm("FINAL WARNING: This is absolutely irreversible. Type 'DELETE' to continue.")) {
                          const input = prompt("Type 'DELETE' to confirm nuclear wipe:");
                          if (input === 'DELETE') {
                            if (!deleteItem) return;
                            const all = [...records];
                            for (const r of all) {
                              await deleteItem(r.id, r.type || "item", { skipRefresh: true });
                            }
                            window.dispatchEvent(new CustomEvent('vault-refresh'));
                            toast.success("Vault completely wiped.");
                            setTimeout(() => window.location.reload(), 1000);
                          }
                        }
                      }
                    }}
                    className="w-full py-5 bg-black border border-red-500 text-red-500 hover:bg-red-500 hover:text-white rounded-2xl font-black flex items-center justify-center gap-3 transition-all uppercase tracking-widest text-xs shadow-2xl"
                  >
                    <AlertCircle className="h-5 w-5" /> Nuclear Wipe (All Data)
                  </button>
                </div>
              </div>

              <div className="h-px bg-red-500/20 my-8" />

              {/* Mock Data Playground */}
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-red-500/20 pb-4">
                  <div className="flex items-center gap-3">
                    <Database className="h-6 w-6 text-emerald-500" />
                    <div>
                      <h4 className="text-xl font-black uppercase tracking-tighter text-emerald-500">Mock Data Playground</h4>
                      <p className="text-xs text-gray-500">Inject sample records to test features or explore modules.</p>
                    </div>
                  </div>
                  <HelpCircle 
                    className="h-5 w-5 text-gray-600 hover:text-white cursor-pointer transition-colors"
                    onClick={() => onOpenHelp?.("settings-mock-data")}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                   <button
                    onClick={async () => {
                      if (confirm("Restore Budget Mock Data? This will allow you to see charts and trends if you have no real data yet.")) {
                        localStorage.removeItem('budget_mock_data_enabled');
                        window.dispatchEvent(new Event('storage'));
                        toast.success("Budget demonstration data re-enabled!");
                      }
                    }}
                    className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/10 hover:bg-emerald-500/10 transition-all text-left group"
                  >
                    <div className="flex items-center gap-3 mb-2">
                       <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 group-hover:scale-110 transition-transform">
                          <Activity className="h-4 w-4" />
                       </div>
                       <div className="font-bold text-sm">Budget Demo Data</div>
                    </div>
                    <p className="text-[10px] text-gray-500 leading-relaxed">Restore sample transactions and goals to explore the Financial Dashboard.</p>
                  </button>

                  <button
                    onClick={async () => {
                      if (confirm("Inject Health Hub Demo Records? This will add sample vitals and medical data (Mock) to explore trends.")) {
                         if (!bulkAddItems) return;
                         // Add mock flag to these specifically
                         const mockHealth = MOCKED_HEALTH.map(h => ({ ...h, is_mock: true }));
                         await bulkAddItems(mockHealth);
                         window.dispatchEvent(new CustomEvent('vault-refresh'));
                         toast.success("Health Hub demonstration data injected!");
                      }
                    }}
                    className="p-4 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/10 transition-all text-left group"
                  >
                    <div className="flex items-center gap-3 mb-2">
                       <div className="p-2 rounded-lg bg-red-400/10 text-red-500 group-hover:scale-110 transition-transform">
                          <Activity className="h-4 w-4" />
                       </div>
                       <div className="font-bold text-sm text-white">Health Hub Demo</div>
                    </div>
                    <p className="text-[10px] text-gray-400 leading-relaxed">Inject sample vitals and medications for testing.</p>
                  </button>

                  <button
                    onClick={async () => {
                      if (confirm("Inject Password Vault Demo Records? This will add sample credentials (Mock) for various services.")) {
                         if (!bulkAddItems) return;
                         // Add mock flag to these specifically
                         const mockPass = MOCKED_PASSWORDS.map(p => ({ ...p, is_mock: true, type: 'password' }));
                         await bulkAddItems(mockPass);
                         window.dispatchEvent(new CustomEvent('vault-refresh'));
                         toast.success("Vault demonstration data injected!");
                      }
                    }}
                    className="p-4 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/10 transition-all text-left group"
                  >
                    <div className="flex items-center gap-3 mb-2">
                       <div className="p-2 rounded-lg bg-purple-400/10 text-purple-400 group-hover:scale-110 transition-transform">
                          <Lock className="h-4 w-4" />
                       </div>
                       <div className="font-bold text-sm text-white">Vault Demo</div>
                    </div>
                    <p className="text-[10px] text-gray-400 leading-relaxed">Inject sample passwords and bank cards for testing.</p>
                  </button>

                  <button
                    onClick={async () => {
                      if (confirm("Inject Subscriptions Demo Records? This will add sample digital services and costs.")) {
                         if (!bulkAddItems) return;
                         const mockSubs = MOCKED_SUBSCRIPTIONS.map(s => ({ ...s, is_mock: true, type: 'subscription' }));
                         await bulkAddItems(mockSubs);
                         window.dispatchEvent(new CustomEvent('vault-refresh'));
                         toast.success("Subscription demonstration data injected!");
                      }
                    }}
                    className="p-4 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/10 transition-all text-left group"
                  >
                    <div className="flex items-center gap-3 mb-2">
                       <div className="p-2 rounded-lg bg-emerald-400/10 text-emerald-500 group-hover:scale-110 transition-transform">
                          <Globe className="h-4 w-4" />
                       </div>
                       <div className="font-bold text-sm text-white">Subscriptions Demo</div>
                    </div>
                    <p className="text-[10px] text-gray-400 leading-relaxed">Inject sample recurring services to test the Billing Architect.</p>
                  </button>

                  <button
                    onClick={async () => {
                      if (confirm("Inject Goals & Tasks Demo? This will add sample objectives and operational tasks.")) {
                         if (!bulkAddItems) return;
                         const mockGoals = MOCKED_GOALS.map(g => ({ ...g, is_mock: true, type: 'goal' }));
                         const mockTasks = MOCKED_TASKS.map(t => ({ ...t, is_mock: t.id.startsWith('mock-'), type: 'task' }));
                         await bulkAddItems([...mockGoals, ...mockTasks]);
                         window.dispatchEvent(new CustomEvent('vault-refresh'));
                         toast.success("Goals & Tasks demonstration data injected!");
                      }
                    }}
                    className="p-4 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/10 transition-all text-left group"
                  >
                    <div className="flex items-center gap-3 mb-2">
                       <div className="p-2 rounded-lg bg-amber-400/10 text-amber-500 group-hover:scale-110 transition-transform">
                          <Target className="h-4 w-4" />
                       </div>
                       <div className="font-bold text-sm text-white">Strategy Demo</div>
                    </div>
                    <p className="text-[10px] text-gray-400 leading-relaxed">Inject sample goals and tasks for the Strategy Engine.</p>
                  </button>

                   <div className="p-4 rounded-2xl border border-blue-500/20 bg-blue-500/5 flex items-center gap-3">
                      <Shield className="h-8 w-8 text-blue-500 opacity-40 shrink-0" />
                      <div className="text-[10px] text-blue-400/80 font-medium italic">
                        Notice: Mock injection never affects your secure passwords.
                      </div>
                   </div>
                </div>
              </div>
            </div>
          )}
        </SettingsCard>
      </div>

      {showPinScreen && (
        <PinAuthScreen
          moduleName="Danger Zone"
          hashedPin="1234"
          theme={theme || "dark"}
          onSuccess={() => { setIsDangerZoneUnlocked(true); setShowPinScreen(false); }}
          onCancel={() => setShowPinScreen(false)}
        />
      )}

      {show2FA && (
        <TwoFactorAuthModal 
          onClose={() => setShow2FA(false)} 
          onEnable={(method: any) => {
            setTwoFactorEnabled(true)
            localStorage.setItem('hub_2fa_enabled', 'true')
            localStorage.setItem('hub_2fa_method', method)
            setShow2FA(false)
            toast.success("Two-factor authentication enabled successfully")
          }} 
        />
      )}

      <ModuleAccessSettings 
        theme={theme || "dark"} 
        records={records} 
        deleteItem={deleteItem}
        bulkAddItems={bulkAddItems}
      />
    </div>
  )
}

function LogoTapActionRow() {
  const [action, setAction] = useLogoTapAction()
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-black/20 border border-white/5">
      <div>
        <div className="font-bold">Logo tap action</div>
        <div className="text-xs opacity-50">Choose what tapping the SLH logo in the header does</div>
      </div>
      <div className="inline-flex rounded-xl bg-black/40 border border-white/10 p-1 text-xs font-bold shrink-0">
        <button
          type="button"
          onClick={() => setAction("menu")}
          className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
            action === "menu" ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
          }`}
        >
          Open menu
        </button>
        <button
          type="button"
          onClick={() => setAction("dashboard")}
          className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
            action === "dashboard" ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
          }`}
        >
          Go to Dashboard
        </button>
      </div>
    </div>
  )
}

function ScrollToTopPreferenceRow() {
  const [enabled, setEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return true
    const raw = localStorage.getItem("slh_show_scroll_to_top")
    return raw === null ? true : raw === "true"
  })

  const toggle = () => {
    const next = !enabled
    setEnabled(next)
    try {
      localStorage.setItem("slh_show_scroll_to_top", String(next))
      window.dispatchEvent(new CustomEvent("slh-scroll-to-top-pref-changed", { detail: { enabled: next } }))
    } catch {
      // ignore
    }
    toast.success(next ? "Scroll-to-top button enabled" : "Scroll-to-top button hidden")
  }

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true)
  const [voiceLang, setVoiceLang] = useState<string>("auto")

  useEffect(() => {
    setVoiceEnabled(getVoiceInputEnabled())
    setVoiceLang(getVoiceInputLanguagePref())
  }, [])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
        <div>
          <div className="font-bold">Show scroll-to-top button</div>
          <div className="text-xs opacity-50">Show floating Back to top button after scrolling down</div>
        </div>
        <button
          type="button"
          onClick={toggle}
          title="Toggle floating scroll-to-top button"
          className={`relative h-8 w-14 rounded-full transition-colors cursor-pointer ${enabled ? "bg-blue-600" : "bg-gray-700"}`}
        >
          <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${enabled ? "translate-x-6" : ""}`} />
        </button>
      </div>

      <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/5">
        <div>
          <div className="font-bold">Enable voice input (Health Hub)</div>
          <div className="text-xs opacity-50">Show microphone dictation button on eligible Health Hub text fields</div>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = !voiceEnabled
            setVoiceEnabled(next)
            setVoiceInputEnabled(next)
            toast.success(next ? "Health Hub voice input enabled" : "Health Hub voice input disabled")
          }}
          title="Toggle Health Hub voice input"
          className={`relative h-8 w-14 rounded-full transition-colors cursor-pointer ${voiceEnabled ? "bg-blue-600" : "bg-gray-700"}`}
        >
          <div className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${voiceEnabled ? "translate-x-6" : ""}`} />
        </button>
      </div>

      {voiceEnabled && (
        <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-black/20 border border-white/5">
          <div>
            <div className="font-bold">Voice input language</div>
            <div className="text-xs opacity-50">Speech recognition language (defaults to your browser language)</div>
          </div>
          <select
            value={voiceLang}
            onChange={(e) => {
              setVoiceLang(e.target.value)
              setVoiceInputLanguagePref(e.target.value)
              toast.success("Voice input language updated")
            }}
            className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
          >
            {VOICE_LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-slate-900">
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}

function ModuleAccessSettings({ 
  theme, 
  records, 
  deleteItem,
  bulkAddItems,
  externalCollapseSignal = null,
}: { 
  theme: string, 
  records: any[], 
  deleteItem: (id: string, type?: string, options?: any) => Promise<void>,
  bulkAddItems?: (items: any[]) => Promise<void>,
  externalCollapseSignal?: { seq: number; expand: boolean } | null,
}) {
  // Single source of truth: exact 12 Core Apps + 8 Quick Tools matching Dashboard
  const DEMO_SUPPORT_SET = new Set<string>(DEMO_MODE_APPS.map((a) => a.id))
  const lockableGroups = [
    {
      id: "core-apps",
      title: "Core Apps",
      items: DASHBOARD_CORE_APPS.map((a) => ({ ...a, supportsMockData: DEMO_SUPPORT_SET.has(a.id) })),
    },
    {
      id: "quick-tools",
      title: "Quick Tools",
      items: DASHBOARD_QUICK_TOOLS.map((a) => ({ ...a, supportsMockData: DEMO_SUPPORT_SET.has(a.id) })),
    },
  ]
  const modules = lockableGroups.flatMap((g) => g.items)

  const [securitySettings, setSecuritySettings] = useState<Record<string, { isLocked: boolean, pin: string }>>(() => {
    try {
      ensurePinReset1234()
      const saved = localStorage.getItem("hub_security_settings")
      return saved ? JSON.parse(saved) : {}
    } catch (e) { return {} }
  })

  const { user: secUser } = useAuth()
  const { prefs: demoModePrefs, setEnabled: setDemoAppEnabled } = useDemoMode(secUser?.id)
  const mockSettings = demoModePrefs.enabled

  const [editingPin, setEditingPin] = useState<string | null>(null)
  const [tempPin, setTempPin] = useState("")

  useEffect(() => {
    const handleTriggerFill = () => handleFillMissingMockData()
    window.addEventListener('trigger-mock-fill', handleTriggerFill)
    return () => window.removeEventListener('trigger-mock-fill', handleTriggerFill)
  }, [records, mockSettings])

  const saveSettings = (newSettings: any) => {
    setSecuritySettings(newSettings)
    localStorage.setItem("hub_security_settings", JSON.stringify(newSettings))
    window.dispatchEvent(new Event("hub_security_settings_changed"))
  }

  const toggleLock = (moduleId: string, mergedChildren: string[] = []) => {
    const current = securitySettings[moduleId] || { isLocked: false, pin: "1234" }
    const isNowLocked = !current.isLocked
    const pinVal = current.pin && current.pin.trim() !== "" ? current.pin : "1234"
    const nextSettings = { ...securitySettings }
    for (const tid of [moduleId, ...mergedChildren]) {
      const prevCur = nextSettings[tid] || { isLocked: false, pin: pinVal }
      nextSettings[tid] = {
        ...prevCur,
        isLocked: isNowLocked,
        pin: prevCur.pin && prevCur.pin.trim() !== "" ? prevCur.pin : pinVal,
      }
    }
    saveSettings(nextSettings)
  }

  const toggleMock = async (moduleId: string) => {
    const newVal = !mockSettings[moduleId];
    
    // If turning OFF, we need to actually remove any mock data from this module
    if (!newVal && deleteItem && records) {
      const confirmCleanup = window.confirm(`Turning off demo data for this module. Would you like to PERMANENTLY REMOVE all currently existing demo records from your database for "${modules.find(m => m.id === moduleId)?.label || moduleId}"? \n\n(Your real data will not be affected)`);
      
      if (confirmCleanup) {
        toast.info("Cleaning up demo data...");
        // Identify mock items for this module. 
        // We look for item_metadata.mock === true OR budget_mock === true
        const mockItems = records.filter(r => {
          if (!isItemMock(r)) return false;
          
          // Match module
          if (moduleId === "passwords" && (r.type === "password" || r.type === "login")) return true;
          if (moduleId === "diary" && r.type === "diary") return true;
          if (moduleId === "financial" && (r.type === "card" || r.type === "payment-card" || r.type === "financial-card")) return true;
          if (moduleId === "type-budget" && r.item_metadata?.is_budget === true) return true;
          if (moduleId === "type-health-records" && (r.type === "health-record" || r.category === "Health Records")) return true;
          if (moduleId === "type-vehicles" && r.type === "vehicle") return true;
          if (moduleId === "type-secure-notes" && (r.type === "note" || r.type === "secure-note")) return true;
          if (moduleId === "secure-database" && r.type === "secure-database-record") return true;
          if (moduleId === "type-tasks" && r.type === "architect-task") return true;
          if (moduleId === "type-subscriptions" && (r.category === "Subscriptions" || r.type === "subscription")) return true;
          if (moduleId === "type-goals" && (r.item_metadata?.is_goal === true || r.category === "Goals")) return true;
          
          return false;
        });

        for (const item of mockItems) {
          await deleteItem(item.id, item.type || "item", { skipRefresh: true });
        }
        window.dispatchEvent(new CustomEvent('vault-refresh'));
        toast.success(`Removed ${mockItems.length} demo records.`);
      }
    }

    setDemoAppEnabled(moduleId as DemoModeAppId, newVal)
    toast.success(`${newVal ? "Enabled" : "Disabled"} demo data for ${modules.find(m => m.id === moduleId)?.label || moduleId}`)
  }

  const handleToggleAllMocks = async () => {
    const isAnyOn = Object.values(mockSettings).some(Boolean);
    const newVal = !isAnyOn; // If any is on, turn all off. If all off, turn all on.
    
    // Add warning when enabling all
    if (newVal) {
      const confirmWarning = window.confirm(
        "WARNING: You are about to turn on Demo Data for ALL modules at once.\n\nThis will instantly place fake demonstration data into your Vault, Passwords, Financial Cards, and every other active list. If you already have your own real, personal data scattered in these modules, it may become confusing to see them mixed with demo records.\n\nPlease note: Turning this OFF later will ONLY remove the fake entries. Your real data will be perfectly safe.\n\nStill, we highly recommend turning demo mode on 'one module at a time' simply for a cleaner viewing experience.\n\nAre you absolutely sure you want to flood the entire app with demo data right now?"
      );
      if (!confirmWarning) return;
    } else {
      // Turning OFF all mocks - cleanup records
      if (deleteItem && records) {
        const confirmCleanup = window.confirm("You are turning off the Master Demo Switch. Would you like to PERMANENTLY DELETE all demo records currently in your vault? \n\n(This ensures your real data is clean and unmixed)");
        if (confirmCleanup) {
          toast.info("Mass cleaning demo data...");
          const mockItems = records.filter(isItemMock);
          for (const item of mockItems) {
            await deleteItem(item.id, item.type || "item", { skipRefresh: true });
          }
          window.dispatchEvent(new CustomEvent('vault-refresh'));
          toast.success(`Cleaned up ${mockItems.length} demo items.`);
        }
      }
    }
    
    DEMO_MODE_APPS.forEach((a) => {
      setDemoAppEnabled(a.id, newVal)
    })
  }

  const handleFillMissingMockData = async () => {
    if (!bulkAddItems) {
      toast.error("Database connection not ready. Please try again in a moment.");
      return;
    }

    const modulesToFill: string[] = [];
    const allPayloads: any[] = [];
    const updatedMocks = { ...mockSettings };
    let totalAdded = 0;

    // Map modules to their mock data helpers
    const moduleMocks: Record<string, any[]> = {
      "type-health-records": MOCKED_HEALTH,
      "passwords": MOCKED_PASSWORDS,
      "type-goals": MOCKED_GOALS,
      "type-subscriptions": MOCKED_SUBSCRIPTIONS,
      "type-budget": MOCKED_BUDGET
    };

    // 1. Identify modules with 0 real records
    modules.forEach(mod => {
      const realRecords = records.filter(r => {
        if (isItemMock(r)) return false;
        
        if (mod.id === "passwords" && (r.type === "password" || r.type === "login")) return true;
        if (mod.id === "type-health-records" && (r.category === "Health Records" || r.category === "Medications" || r.item_metadata?.is_vital)) return true;
        if (mod.id === "type-goals" && (r.category === "Goals" || r.item_metadata?.is_goal)) return true;
        if (mod.id === "type-subscriptions" && (r.category === "Subscriptions" || r.type === "subscription")) return true;
        if (mod.id === "type-budget" && (r.category === "Budget" || r.item_metadata?.is_budget)) return true;
        
        return false;
      });

      if (realRecords.length === 0 && moduleMocks[mod.id]) {
        modulesToFill.push(mod.label);
        
        const mocks = moduleMocks[mod.id].map(m => ({
          ...m,
          id: undefined,
          item_metadata: {
            ...m.item_metadata,
            mock: true,
            is_mock: true
          }
        }));
        
        allPayloads.push(...mocks);
        updatedMocks[mod.id] = true;
        totalAdded += mocks.length;
      }
    });

    if (allPayloads.length === 0) {
      toast.info("All modules already contain real data. No mock data was added.");
      return;
    }

    const confirmModuleFill = window.confirm(
      `DEMO DATA INJECTION:\n\nWe found that the following modules are empty:\n• ${modulesToFill.join("\n• ")}\n\nWould you like to populate them with ${totalAdded} high-fidelity demo records? \n\n(Modules with your existing real data will be skipped)`
    );
    if (!confirmModuleFill) return;

    toast.info("Populating modules...");
    try {
      await bulkAddItems(allPayloads);
      DEMO_MODE_APPS.forEach((a) => {
        if (updatedMocks[a.id]) setDemoAppEnabled(a.id, true)
      })
      toast.success(`Successfully populated ${totalAdded} demo records across empty modules.`);
    } catch (e) {
      toast.error("Failed to populate demo data. Please try again.");
      console.error(e);
    }
  }

  const handleSetPin = (moduleId: string, mergedChildren: string[] = []) => {
    if (tempPin.length !== 4) return alert("PIN must be 4 digits")
    const nextSettings = { ...securitySettings }
    for (const tid of [moduleId, ...mergedChildren]) {
      const current = nextSettings[tid] || { isLocked: false, pin: tempPin }
      nextSettings[tid] = { ...current, pin: tempPin }
    }
    saveSettings(nextSettings)
    setEditingPin(null)
    setTempPin("")
  }

  const [isOpen, setIsOpen] = useState(false)

  // Obey main Settings Collapse all / Expand all toggle
  useEffect(() => {
    if (!externalCollapseSignal || externalCollapseSignal.seq === 0) return
    setIsOpen(externalCollapseSignal.expand)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCollapseSignal?.seq])

  const lockedCount = modules.filter((m) => Boolean(securitySettings[m.id]?.isLocked)).length

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="w-full px-3.5 py-2.5 bg-slate-950/90 hover:bg-slate-950 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          <Shield className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-emerald-300 truncate">
            Configure Access Controls
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300 shrink-0">
            {lockedCount}/{modules.length} locked
          </span>
        </div>
      </button>

      {isOpen && (
        <div className="p-4 border-t border-white/10 animate-in fade-in slide-in-from-top-2">
          {/* Per-User Show Demo Data Toggles */}
          <div className={`p-4 mb-4 rounded-2xl border space-y-3 ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-black/40 border-white/10'}`}>
            <div>
              <h4 className={`text-sm font-bold ${theme === 'light' ? 'text-gray-900' : 'text-white'}`}>Show Demo Data (Per App)</h4>
              <p className="text-[10px] text-gray-400 mt-0.5">
                Saved per user across your devices. Turning demo data off only hides sample rows — it never deletes or changes your real records.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {DEMO_MODE_APPS.map((app) => {
                const isOn = Boolean(mockSettings[app.id])
                return (
                  <label
                    key={app.id}
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer text-xs ${
                      theme === 'light' ? 'bg-white border-slate-200 text-slate-900' : 'bg-white/[0.03] border-white/10 text-slate-200'
                    }`}
                  >
                    <span className="font-semibold truncate">{app.label}</span>
                    <input
                      type="checkbox"
                      checked={isOn}
                      onChange={(e) => setDemoAppEnabled(app.id, e.target.checked)}
                      className="h-4 w-4 accent-amber-500 shrink-0"
                    />
                  </label>
                )
              })}
            </div>
          </div>

          {/* Master Mock Toggle */}
          <div className={`flex items-center justify-between p-4 mb-4 rounded-2xl border transition-all ${theme === 'light' ? 'bg-yellow-50 border-yellow-200' : 'bg-black/40 border-yellow-500/20 shadow-lg shadow-yellow-500/5'}`}>
            <div className="flex items-center gap-3">
               <div className={`p-2 rounded-lg ${Object.values(mockSettings).some(Boolean) ? 'bg-yellow-500/20 text-yellow-400' : 'bg-gray-500/10 text-gray-500'}`}>
                 <Database className="h-5 w-5" />
               </div>
               <div>
                 <h4 className={`text-sm font-bold ${theme === 'light' ? 'text-gray-900' : 'text-white'}`}>Master Demo Data Switch</h4>
                 <p className="text-[10px] text-gray-400 mt-1 max-w-[280px]">
                    Turn Demo Mode ON/OFF across all modules simultaneously. <br/>
                    <span className="text-yellow-500 font-bold mt-1 inline-block">Heads up: We recommend turning these on one-by-one instead.</span><br/>
                    <span className="opacity-70">Turning Demo off deletes the fake data, your real data is never touched.</span>
                 </p>
               </div>
            </div>
            <div className="flex items-center gap-2">
                <button
                    onClick={handleFillMissingMockData}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg ${theme === 'light' ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/20' : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-500/30'}`}
                    title="Fill Empty Modules with Demo Data"
                >
                    <Plus className="h-4 w-4" /> Fill All
                </button>
                <button
                    onClick={handleToggleAllMocks}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-all focus:outline-none ${Object.values(mockSettings).some(Boolean) ? 'bg-yellow-500' : 'bg-gray-700'}`}
                    title="Toggle Master Mock Data"
                >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${Object.values(mockSettings).some(Boolean) ? "translate-x-6" : "translate-x-1"}`} />
                </button>
            </div>
          </div>

          <div className="space-y-4">
          {lockableGroups.map((group) => {
            const allGroupLocked = group.items.every((m) => Boolean(securitySettings[m.id]?.isLocked))
            const toggleGroupLock = () => {
              const nextSettings = { ...securitySettings }
              const nextLocked = !allGroupLocked
              for (const m of group.items) {
                for (const tid of [m.id, ...(m.mergedChildren || [])]) {
                  const cur = nextSettings[tid] || { isLocked: false, pin: "1234" }
                  nextSettings[tid] = {
                    ...cur,
                    isLocked: nextLocked,
                    pin: cur.pin && cur.pin.trim() !== "" ? cur.pin : "1234",
                  }
                }
              }
              saveSettings(nextSettings)
            }

            return (
              <div
                key={group.id}
                className={`rounded-2xl border p-3.5 space-y-3 ${
                  theme === "light" ? "bg-gray-50/70 border-gray-200" : "bg-black/25 border-white/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <span className="text-[11px] font-black uppercase tracking-widest text-gray-300">
                    {group.title} ({group.items.length})
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allGroupLocked}
                      onChange={toggleGroupLock}
                      className="rounded accent-blue-500 cursor-pointer"
                    />
                    <span>Select all</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {group.items.map((mod) => {
                    const setting = securitySettings[mod.id] || { isLocked: false, pin: "" }
                    const isMockEnabled = mockSettings[mod.id] || false
                    const isEditing = editingPin === mod.id

                    return (
                      <div key={mod.id} className={`p-3.5 rounded-xl flex items-center justify-between gap-2 transition-all ${theme === 'light' ? 'bg-white border border-gray-200' : 'bg-black/30 border border-white/5 hover:border-white/10'}`}>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ModuleIcon id={mod.id} size={18} dimmed={!setting.isLocked} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className={`font-medium text-sm truncate ${theme === 'light' ? 'text-gray-900' : 'text-gray-200'}`}>{mod.label}</h3>
                              {setting.isLocked ? <Lock className="h-3.5 w-3.5 text-emerald-500 shrink-0" /> : <Unlock className="h-3.5 w-3.5 text-gray-500 shrink-0" />}
                              {mod.mergedChildrenLabels?.length > 0 && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-gray-400 border border-white/10">
                                  incl. {mod.mergedChildrenLabels.join(", ")}
                                </span>
                              )}
                            </div>
                            {setting.isLocked && (
                              <div className="flex flex-col gap-0.5 mt-0.5">
                                <p className="text-[10px] text-gray-500 font-mono">PIN: {setting.pin ? "••••" : "Not Set"}</p>
                                {(!setting.pin || setting.pin === "1234") && (
                                  <span className="text-[10px] text-amber-400 font-medium">Default PIN is 1234 - change it</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {/* Mock Data Toggle ONLY where module supports demo data */}
                          {mod.supportsMockData && (
                            <div className="flex flex-col items-center gap-1 border-r border-white/10 pr-3">
                              <span className="text-[9px] uppercase tracking-wider text-gray-500 font-bold">Mock Data</span>
                              <div className="flex items-center gap-1.5">
                                <Database className={`h-3.5 w-3.5 ${isMockEnabled ? 'text-yellow-400' : 'text-gray-500'}`} />
                                <button
                                  type="button"
                                  onClick={() => toggleMock(mod.id)}
                                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-all focus:outline-none cursor-pointer ${isMockEnabled ? 'bg-yellow-500' : 'bg-gray-700'}`}
                                  title="Toggle Mock/Demo Data"
                                >
                                  <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${isMockEnabled ? "translate-x-5" : "translate-x-1"}`} />
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Lock Toggle */}
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-[9px] uppercase tracking-wider text-gray-500 font-bold">Lock</span>
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 animate-in fade-in slide-in-from-right-5 mt-1">
                                <input
                                  type="text"
                                  maxLength={4}
                                  placeholder="PIN"
                                  value={tempPin}
                                  onChange={(e) => setTempPin(e.target.value.replace(/[^0-9]/g, ''))}
                                  className={`w-14 px-2 py-1 text-center text-sm rounded bg-transparent border focus:outline-none focus:border-blue-500 ${theme === 'light' ? 'border-gray-300' : 'border-white/20'}`}
                                  autoFocus
                                />
                                <button type="button" onClick={() => handleSetPin(mod.id, mod.mergedChildren)} className="p-1 hover:bg-green-500/20 text-green-500 rounded transition-colors"><Check className="h-4 w-4" /></button>
                                <button type="button" onClick={() => { setEditingPin(null); setTempPin("") }} className="p-1 hover:bg-red-500/20 text-red-500 rounded transition-colors"><X className="h-4 w-4" /></button>
                              </div>
                            ) : (
                              <div className="flex items-center mt-0.5">
                                {setting.isLocked && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingPin(mod.id)}
                                    className="text-[10px] font-medium text-blue-400 hover:text-blue-300 transition-colors mr-1.5"
                                  >
                                    PIN
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleLock(mod.id, mod.mergedChildren)}
                                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/50 cursor-pointer ${setting.isLocked ? 'bg-blue-600' : 'bg-gray-700'}`}
                                  title="Toggle Access Lock (includes merged sub-apps)"
                                >
                                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${setting.isLocked ? "translate-x-6" : "translate-x-1"}`} />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          </div>
        </div>
      )}
    </div>
  )
}
