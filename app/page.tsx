"use client"

import { useState, useEffect, useRef, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useSmartBack } from "@/hooks/use-smart-back"
import Login from "@/components/login"
import PinAuthScreen from "@/components/security/pin-auth-screen"
import { ForcePasswordChangeScreen } from "@/components/security/force-password-change-screen"
import { getControlledAppIdForPage } from "@/lib/app-access-control"
import { ensurePinReset1234 } from "@/lib/pin-security"
import { useAuth } from "@/components/auth-provider"
import { useDemoMode } from "@/lib/demo-mode"
import { useVault } from "@/hooks/use-vault"
import { recordPageVisit } from "@/lib/recent-visits"

import Header from "@/components/header"
import Sidebar from "@/components/sidebar"
import { SlhMenuDrawer } from "@/components/slh-menu-drawer"
import { recordRecentPage } from "@/lib/appearance-settings"
import { resolveNavigationTarget } from "@/lib/navigation-resolver"
import Dashboard from "@/components/dashboard"
import CentralCalendarPage from "@/components/central-calendar-page"
import Passwords from "@/components/passwords"
import PersonalInfo from "@/components/personal-info"
import FinancialCards from "@/components/financial-cards"
import GeneratePassword from "@/components/generate-password"
import Settings from "@/components/settings"
import PlaceholderPage from "@/components/placeholder-page"
import ErrorBoundary from "@/components/error-boundary"
import UserSettings from "@/components/user-settings"
import SecureFileStorage from "@/components/secure-file-storage"
import HealthInsurance from "@/components/health-insurance"
import SecurityAudit from "@/components/security-audit"
import HealthRecords from "@/components/health-records"
import { HealthVoiceScope } from "@/components/health-ui/health-voice-scope"
import Medications from "@/components/medications"
import HealthDiary from "@/components/health-diary"
import Vehicles from "@/components/vehicles"
import Business from "@/components/business"
import Assets from "@/components/assets"
import HealthPortals from "@/components/health-portals"
import Doctors from "@/components/doctors"
import DigitalLife from "@/components/digital-life"
import Diary from "@/components/diary"
import Knowledge from "@/components/knowledge"
import Travel from "@/components/travel"
import Goals from "@/components/goals"
import BudgetManager from "@/components/budget-manager"
import SubDashboard from "@/components/sub-dashboard"
import MediaVault from "@/components/media-vault"
import VehicleDocs from "@/components/vehicle-docs"
import MaintenanceLogs from "@/components/maintenance-logs"
import Subscriptions from "@/components/subscriptions"
import EnergyMood from "@/components/energy-mood"
import SmartBills from "@/components/smart-bills"
import { sidebarSections } from "@/lib/sidebar-config"
import HelpModal from "@/components/modals/help-modal"
import SecureNotes from "@/components/secure-notes"
import StickyNotes from "@/components/StickyNotes"
import SecureDatabaseExternalShell from "@/components/secure-database/SecureDatabaseExternalShell"
import GdftShell from "@/components/gdft/GdftShell"
import SocialSecurityApp from "@/components/social-security/SocialSecurityApp"
import { SS_ENTRY_URL_KEY } from "@/lib/social-security-settings"
import { recordExternalAppEntry } from "@/lib/external-app-settings"
import AppDevJournalShell from "@/components/app-dev-journal/AppDevJournalShell"
import { HealthAppShell } from "@/components/health-ui/health-app-shell"
import { isHealthAppPage, rememberSlhReturnPage } from "@/lib/health-route-map"
import DoctorVisitHub from "@/components/doctor-visit-hub/DoctorVisitHub"
import ContactsApp from "@/components/contacts/ContactsApp"
import TodoApp from "@/components/todo/TodoApp"
import HomeAutomationPage from "@/components/home-automation"
import { ShowcaseGalleryPage } from "@/components/showcase/ShowcaseGalleryPage"
import { Minimize } from "lucide-react"

function HomeContent() {
  // Security audit data (Mock for now, needs real calculation later)
  const [securityAuditData, setSecurityAuditData] = useState({
    score: 36,
    reused: 138,
    lastChange: "11 months ago",
    passwordsData: [],
  })

  // Security & Settings State
  const [autoLockTimeout, setAutoLockTimeout] = useState(30)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false)

  // Theme state
  const [theme, setTheme] = useState("dark")

  // 1. Initial State
  const searchParams = useSearchParams()
  const router = useRouter()
  // Ensure we initialize exactly to the desired start state to avoid flicker/loops
  const [activePage, setActivePage] = useState(() => {
    if (typeof window !== "undefined") {
      const pageParam = new URLSearchParams(window.location.search).get("page")
      if (pageParam) return pageParam
      const savedStartup = localStorage.getItem("hub_startup_page")
      if (savedStartup) return savedStartup
    }
    return "dashboard"
  })
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [slhMenuOpen, setSlhMenuOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [helpInitialPage, setHelpInitialPage] = useState<string | undefined>(undefined)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [startupPage, setStartupPage] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem("hub_startup_page") || "dashboard"
    }
    return "dashboard"
  })

  // Swipe-to-open sidebar gesture
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0]
    touchStartX.current = touch.clientX
    touchStartY.current = touch.clientY
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return
    const touch = e.changedTouches[0]
    const deltaX = touch.clientX - touchStartX.current
    const deltaY = Math.abs(touch.clientY - touchStartY.current)

    // Allow more vertical wobble for angled swipes
    if (deltaY > 80) return

    // Old global sidebar removed in all apps (replaced by Dashboard + External App menus)
    touchStartX.current = null
    touchStartY.current = null
  }

  // Auth from Context
  const { user, loading: authLoading, signOut, isLocked, setIsLocked, isAdmin, mustChangePassword, accessSnapshot, getAppAccess, refreshAccessControl } = useAuth()

  // Fullscreen listener
  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", handleFullscreenChange)
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange)
  }, [])

  // -- Navigation History & Scroll Memory --
  const { smartBack } = useSmartBack()
  const [navHistory, setNavHistory] = useState<string[]>([])
  const scrollPositions = useRef<Record<string, number>>({})

  const isHealthHubPage = (page: string) => isHealthAppPage(page)

  const handleNavigate = (page: string) => {
    if (!isHealthAppPage(activePage) && isHealthAppPage(page)) {
      rememberSlhReturnPage(activePage)
    }
    if (page === "doctor-visit-hub" || page === "type-doctor-visit-hub") {
      router.push("/doctor-visit-hub")
      return
    }
    const visitHubSectionMap: Record<string, string> = {
      "type-visit-hub-letters": "letters",
      "type-visit-hub-referrals": "referrals",
      "type-visit-hub-questions": "questions",
      "type-visit-hub-summary": "summary",
    }
    if (page === "type-visit-hub-notes") {
      router.push("/?page=type-health-records&tab=notes")
      recordRecentPage("type-visit-hub-notes")
      return
    }
    if (visitHubSectionMap[page]) {
      if (typeof window !== "undefined") {
        window.location.href = `/doctor-visit-hub?section=${visitHubSectionMap[page]}`
        return
      }
    }
    recordRecentPage(page)
    if (page === activePage) return
    if (typeof window !== "undefined") {
      const currentFullUrl = window.location.pathname + window.location.search
      const currentLabel = activePage === "dashboard" ? "Dashboard" : activePage.replace(/^type-/, "").replace(/-/g, " ")
      if (page === "type-social-security" && activePage !== "type-social-security") {
        try {
          sessionStorage.setItem(SS_ENTRY_URL_KEY, currentFullUrl)
        } catch {}
      }
      if (page === "secure-database") recordExternalAppEntry("secure-database", currentFullUrl, currentLabel)
      if (page === "type-app-dev-journal") recordExternalAppEntry("app-dev-journal", currentFullUrl, currentLabel)
      if (page === "type-ag-tracker") recordExternalAppEntry("ag-tracker", currentFullUrl, currentLabel)
      if (page === "calendar") recordExternalAppEntry("calendar", currentFullUrl, currentLabel)
    }
    const mainEl = document.getElementById("main-scroll-container")
    if (mainEl && typeof window !== "undefined") scrollPositions.current[activePage] = mainEl.scrollTop
    setNavHistory(prev => [...prev, activePage])
    setActivePage(page)
    router.push(`/?page=${page}`, { scroll: false })
  }

  const handleBack = () => {
    const mainEl = document.getElementById("main-scroll-container")
    if (mainEl && typeof window !== "undefined") scrollPositions.current[activePage] = mainEl.scrollTop

    // Health Hub pages use real browser history via useSmartBack (with safe parent fallback on refresh/deep link)
    if (isHealthHubPage(activePage)) {
      const currentTab = searchParams.get("tab")
      const isSubTab =
        (activePage === "type-health-records" && currentTab && currentTab !== "dashboard") ||
        activePage === "type-vitals" ||
        activePage === "type-medications" ||
        activePage === "type-pillbox" ||
        activePage === "type-health-ai" ||
        activePage === "doctor-visit-hub" ||
        activePage.startsWith("type-visit-hub-")
      const fallbackUrl = isSubTab
        ? "/?page=type-health-records&tab=dashboard"
        : "/?page=dashboard"
      smartBack(fallbackUrl)
      return
    }

    // Use real browser history so Back always steps back through every visited page
    // (including Subscriptions -> AG Tracker, and Dashboard -> previous page all the way back)
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back()
      return
    }

    if (navHistory.length > 0) {
      const newHistory = [...navHistory]
      const prevPage = newHistory.pop()
      setNavHistory(newHistory)
      if (prevPage) {
        setActivePage(prevPage)
        router.push(`/?page=${prevPage}`, { scroll: false })
        return
      }
    }

    if (activePage !== "dashboard") {
      setActivePage("dashboard")
      router.push("/?page=dashboard", { scroll: false })
    }
  }

  // Record every non-dashboard page visit so Dashboard Recents Log shows the last 10 instances across all pages
  useEffect(() => {
    if (typeof window === "undefined") return
    if (!activePage || activePage === "dashboard") return
    const currentUrl = window.location.pathname + window.location.search
    recordPageVisit(activePage, undefined, currentUrl)
  }, [activePage, searchParams])

  // Restore scroll positions when activePage changes
  useEffect(() => {
    if (typeof window === "undefined") return
    const pos = scrollPositions.current[activePage] || 0
    
    // Use a slightly longer sequence for complex pages
    const restore = () => {
      const mainEl = document.getElementById("main-scroll-container")
      if (mainEl) {
        mainEl.scrollTo({ top: pos, behavior: "instant" })
        return true
      }
      return false
    }

    // Attempt 1: Immediate
    restore()

    // Attempt 2: Short delay
    const tm1 = setTimeout(restore, 50)
    
    // Attempt 3: Medium delay (most reliable for complex lists)
    const tm2 = setTimeout(restore, 250)

    // Attempt 4: Safety catch for very slow renders
    const tm3 = setTimeout(restore, 600)
    
    return () => {
      clearTimeout(tm1)
      clearTimeout(tm2)
      clearTimeout(tm3)
    }
  }, [activePage])

  // Restore scroll positions after closing Help Modal
  const lastScrollHelp = useRef(0)
  useEffect(() => {
    if (typeof window === "undefined") return
    const mainEl = document.getElementById("main-scroll-container")
    if (!mainEl) return
    
    if (helpOpen) {
      lastScrollHelp.current = mainEl.scrollTop
    } else {
      const tm = setTimeout(() => {
        mainEl.scrollTo({ top: lastScrollHelp.current, behavior: "instant" })
      }, 50)
      return () => clearTimeout(tm)
    }
  }, [helpOpen])

  // Listen for help requests from child components (e.g., StickyNotes help button)
  useEffect(() => {
    const handleOpenHelp = (e: any) => {
      const pageId = e.detail?.pageId
      if (pageId) setHelpInitialPage(pageId)
      setHelpOpen(true)
    }
    window.addEventListener('slh_open_help', handleOpenHelp)
    return () => window.removeEventListener('slh_open_help', handleOpenHelp)
  }, [])

  // Deep-link Help modal via ?help=<topicId> (e.g., from Chrome Extension "Full guide" button)
  useEffect(() => {
    if (authLoading || isLocked || !user) return
    const helpParam = searchParams.get("help")
    if (!helpParam) return
    setHelpInitialPage(helpParam)
    setHelpOpen(true)
    if (typeof window !== "undefined") {
      const cleanParams = new URLSearchParams(window.location.search)
      cleanParams.delete("help")
      const newQuery = cleanParams.toString()
      window.history.replaceState({}, "", `/${newQuery ? "?" + newQuery : ""}`)
    }
  }, [authLoading, isLocked, user, searchParams])

  // 2. CONSOLIDATED STARTUP & NAVIGATION EFFECT
  useEffect(() => {
    if (authLoading) return

    const pageParam = searchParams.get("page")
    const savedStartup = localStorage.getItem("hub_startup_page") || "dashboard"
    const isRecovery = (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) || searchParams.get('type') === 'recovery'
    
    // Sync local state for Settings UI
    if (savedStartup !== startupPage) setStartupPage(savedStartup)

    // A. Unified Landing Logic (Startup preference vs URL sync vs Session Override)
    let forcePage: string | null = null
    if (typeof window !== 'undefined') {
      forcePage = sessionStorage.getItem('slh_target_page')
      if (forcePage) sessionStorage.removeItem('slh_target_page')
    }

    const isNavigated = navHistory.length > 0
    const desiredPage = forcePage || pageParam || (isNavigated || isRecovery ? "dashboard" : savedStartup)

    if (!isLocked && user) {
      if (desiredPage !== activePage) {
        console.log(`🚀 Navigating to: ${desiredPage} (Context: ${forcePage ? 'Session' : pageParam ? 'URL' : 'Startup'})`)
        const mainEl = document.getElementById("main-scroll-container")
        if (mainEl && typeof window !== "undefined") scrollPositions.current[activePage] = mainEl.scrollTop
        setActivePage(desiredPage)
      }

      // Always sync URL when landing on a non-dashboard page via Startup preference
      if (!pageParam && desiredPage !== "dashboard") {
        router.replace(`/?page=${encodeURIComponent(desiredPage)}`, { scroll: false })
      }
    }

    // C. Reset history on lock to ensure startup preference applies on next unlock
    if (isLocked && navHistory.length > 0) {
      setNavHistory([])
    }

    // D. Clean URL tokens while preserving page (SKIP if recovery flow is active)
    if (!isRecovery && typeof window !== 'undefined' && (searchParams.get('access_token') || searchParams.get('refresh_token'))) {
      const cleanParams = new URLSearchParams(window.location.search)
      cleanParams.delete('access_token')
      cleanParams.delete('refresh_token')
      const newQuery = cleanParams.toString()
      window.history.replaceState({}, '', `/${newQuery ? '?' + newQuery : ''}`)
    }
  }, [user, isLocked, authLoading, searchParams, activePage, startupPage, navHistory.length])

  // E. Auto-lock suspend/resume for GDFT and App Dev Journal
  useEffect(() => {
    if (activePage === "type-gdft" || activePage === "type-app-dev-journal") {
      window.dispatchEvent(new Event('autoLockSuspend'))
    } else {
      window.dispatchEvent(new Event('autoLockResume'))
    }
  }, [activePage])

  const [securitySettings, setSecuritySettings] = useState<Record<string, { isLocked: boolean, pin: string }>>(() => {
    if (typeof window !== 'undefined') {
      try {
        ensurePinReset1234()
        const saved = localStorage.getItem("hub_security_settings")
        if (saved) return JSON.parse(saved)
      } catch (e) {}
    }
    return {}
  })
  const [unlockedModules, setUnlockedModules] = useState<string[]>([])
  const { prefs: demoModePrefs } = useDemoMode(user?.id)
  const mockSettings = demoModePrefs.enabled

  // Load security & mock settings on mount, update on activePage change, and listen for live updates
  useEffect(() => {
    const handleStorage = () => {
      try {
        ensurePinReset1234()
        const savedSec = localStorage.getItem("hub_security_settings")
        if (savedSec) setSecuritySettings(JSON.parse(savedSec))
      } catch (e) {
        console.error("Failed to load settings", e)
      }
    }

    const handleTimeoutSync = (e: any) => {
      let timeoutVal: number | null = null;
      if (e.detail?.timeout !== undefined) {
        timeoutVal = parseFloat(e.detail.timeout);
      } else {
        const saved = localStorage.getItem("auto_lock_timeout");
        if (saved && saved !== "disabled") {
          timeoutVal = parseFloat(saved);
        }
      }
      
      if (timeoutVal !== null && !isNaN(timeoutVal)) {
        setAutoLockTimeout(timeoutVal);
      }
    }

    handleStorage()
    handleTimeoutSync({ detail: {} }) // Initial load for timeout
    
    window.addEventListener("hub_security_settings_changed", handleStorage)
    window.addEventListener("autoLockTimeoutChanged", handleTimeoutSync as EventListener)
    window.addEventListener("storage", handleStorage) // Pick up hub_mock_settings
    
    return () => {
      window.removeEventListener("hub_security_settings_changed", handleStorage)
      window.removeEventListener("autoLockTimeoutChanged", handleTimeoutSync as EventListener)
      window.removeEventListener("storage", handleStorage)
    }
  }, [activePage])


  // Data from Supabase Hook
  const {
    records,
    items,
    folders,
    loading: vaultLoading,
    addItem,
    addFolder,
    updateItem,
    updateFolder,
    deleteItem,
    bulkAddItems, // Destructure bulkAddItems
    fetchItemDetails,
    refresh
  } = useVault()
  // Note: We need to adapt the setRecords for legacy components if they rely on it heavily,
  // OR update the components to use specific handlers.
  // For now, we will create a wrapper "setRecords" that logs a warning or tries to map logic.
  // Ideally, we'd update Dashboard/Passwords to take specific handlers.

  // Temporary bridge: Some components overwrite "records" state directly.
  // We need to pass the real handlers to them. 
  // Let's modify the props passed to children to use the new handlers.

  // Handle global refresh events (from deep components like Settings optimized loops)
  useEffect(() => {
    const handleRefresh = () => {
      console.log("🔄 Global vault refresh triggered")
      refresh()
    }
    window.addEventListener('vault-refresh', handleRefresh)
    return () => window.removeEventListener('vault-refresh', handleRefresh)
  }, [refresh])

  // Apply theme to document body
  useEffect(() => {
    if (theme === "light") {
      document.body.classList.add("light-mode")
      document.body.classList.remove("dark-mode")
    } else {
      document.body.classList.add("dark-mode")
      document.body.classList.remove("light-mode")
    }
  }, [theme])

  // Toggle theme
  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  // Handle logout (always truly signs out; use "Lock Vault" to lock without signing out)
  const handleLogout = async () => {
    setNavHistory([])
    setActivePage("dashboard")
    scrollPositions.current = {} // Reset scroll memory on logout
    await signOut()
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0F172A] text-white">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    )
  }

  // Render full sign-in page only when not signed in (when locked, keep app mounted underneath to preserve unsaved screen state)
  if (!user) {
    return (
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0F172A] text-white">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
        </div>
      }>
        <Login isUnlockMode={false} />
      </Suspense>
    )
  }

  // Forced password change gate for admin-created / password-reset accounts:
  // Blocks all apps, menus, and settings until the temporary password is replaced.
  if (mustChangePassword) {
    return (
      <ForcePasswordChangeScreen
        email={user.email}
        onComplete={refreshAccessControl}
        onSignOut={signOut}
      />
    )
  }

  // Inject handlers into components
  // We will need to update Dashboard and Passwords to accept `addItem` etc instead of `setRecords`
  // But for this step, we'll pass them as extra props and rely on `records` being the source of truth.

  const commonProps = {
    records,
    items,
    folders,
    addItem,
    addFolder,
    updateItem,
    updateFolder,
    deleteItem,
    bulkAddItems: bulkAddItems as ((items: any[]) => Promise<void>) | undefined,
    fetchItemDetails,
    autoLockTimeout,
    setAutoLockTimeout,
    twoFactorEnabled,
    setTwoFactorEnabled,
    startupPage,
    setStartupPage,
    refresh,
    theme,
    toggleTheme,
    setActivePage: handleNavigate, // Use history-aware navigation
    setRecords: () => console.warn("Direct setRecords not supported in Supabase mode"), // Placeholder
    onOpenHelp: (targetId?: string) => {
      if (targetId) setHelpInitialPage(targetId)
      else setHelpInitialPage(undefined)
      setHelpOpen(true)
    },
    isFullscreen,
    setIsFullscreen,
    mockSettings // Pass down to modules
  }




  // Render active page based on state
  const renderActivePage = () => {
    // Enforce server-backed App Access Control for all 26 Dashboard apps (and sub-app aliases).
    // Admin always has full control; non-admins get 22 default-allowed apps unless explicitly overridden.
    const controlledAppKey = getControlledAppIdForPage(activePage)

    if (!isAdmin && accessSnapshot && controlledAppKey) {
      const level = getAppAccess(controlledAppKey)
      if (level === "none") {
        return (
          <div className="max-w-lg mx-auto my-12 p-6 rounded-2xl bg-[#1a1a1a] border border-white/10 text-center space-y-3">
            <h2 className="text-lg font-black text-white">App Access Not Granted</h2>
            <p className="text-xs text-gray-400">
              Your account does not currently have access to this app. Ask the SLH administrator to grant View or Full Control in Settings → App Access Control.
            </p>
            <button
              type="button"
              onClick={() => handleNavigate("dashboard")}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
            >
              Back to Dashboard
            </button>
          </div>
        )
      }
    }

    // Check lock status (all Health Hub pages also respect the Health Records PIN lock)
    const effectiveLockKey =
      securitySettings[activePage]?.isLocked
        ? activePage
        : isHealthHubPage(activePage) && securitySettings["type-health-records"]?.isLocked
          ? "type-health-records"
          : activePage
    const lockConfig = securitySettings[effectiveLockKey]
    if (lockConfig?.isLocked && !unlockedModules.includes(effectiveLockKey)) {
      return (
        <PinAuthScreen
          moduleName={effectiveLockKey === "type-health-records" ? "Health Records" : activePage.replace('type-', '').replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          hashedPin={lockConfig.pin}
          theme={theme}
          onSuccess={() => {
            setUnlockedModules(prev => Array.from(new Set([...prev, effectiveLockKey, activePage])))
            try {
              sessionStorage.setItem("slh_unlocked_" + effectiveLockKey, "true")
              sessionStorage.setItem("slh_unlocked_" + activePage, "true")
            } catch (e) {}
          }}
          onCancel={() => {
            if (isHealthHubPage(activePage)) {
              setActivePage("dashboard")
              router.replace("/?page=dashboard", { scroll: false })
            } else {
              handleBack()
            }
          }} // Avoid lock screen bounce loop on Health pages
        />
      )
    }

    switch (activePage) {
      case "dashboard":
        return <Dashboard {...commonProps} securitySettings={securitySettings} />
      case "calendar":
        return <CentralCalendarPage records={records} theme={theme} onBack={() => handleBack()} />
      case "passwords":
        return <Passwords {...commonProps} onBack={handleBack} />
      case "personal-info":
        return <PersonalInfo {...commonProps} />
      case "financial-cards":
        return <FinancialCards {...commonProps} />
      case "generate-password":
        return <GeneratePassword />
      case "secure-database":
        return <SecureDatabaseExternalShell setActivePage={handleNavigate} onOpenHelp={commonProps.onOpenHelp} />
      case "settings":
        return <Settings {...commonProps} />
      case "user-settings":
        return <UserSettings />
      case "secure-file-storage":
        return <SecureFileStorage {...commonProps} />
      case "security-audit":
        return (
          <SecurityAudit
            records={records}
            securityAuditData={securityAuditData}
            setSecurityAuditData={setSecurityAuditData}
            updateItem={updateItem}
          />
        )
      // Health Hub Routes (strictly scoped with HealthVoiceScope for dictation)
      case "type-health-records":
        return <HealthVoiceScope><HealthRecords key="type-health-records" {...commonProps} initialTab={(searchParams.get("tab") as any) || "dashboard"} /></HealthVoiceScope>
      case "type-health-issues":
        return <HealthVoiceScope><HealthRecords key="type-health-issues" {...commonProps} initialTab="issues" /></HealthVoiceScope>
      case "type-condition-explorer":
        return <HealthVoiceScope><HealthRecords key="type-condition-explorer" {...commonProps} initialTab="conditions" /></HealthVoiceScope>
      case "type-vitals":
        return <HealthVoiceScope><HealthRecords key="type-vitals" {...commonProps} initialTab="vitals" /></HealthVoiceScope>
      case "type-lab-results":
        return <HealthVoiceScope><HealthRecords key="type-lab-results" {...commonProps} initialTab="labs" /></HealthVoiceScope>
      case "type-medications":
        return <HealthVoiceScope><HealthRecords key="type-medications" {...commonProps} initialTab="meds" /></HealthVoiceScope>
      case "type-pillbox":
        return <HealthVoiceScope><HealthRecords key="type-pillbox" {...commonProps} initialTab="pillbox" /></HealthVoiceScope>
      case "type-health-ai":
        return <HealthVoiceScope><HealthRecords key="type-health-ai" {...commonProps} initialTab="ai" /></HealthVoiceScope>
      case "type-health-diary":
        return (
          <HealthVoiceScope>
            <HealthAppShell activeItemId="health-diary" onOpenHelp={commonProps.onOpenHelp}>
              <div className="p-4 md:p-6"><HealthDiary {...commonProps} /></div>
            </HealthAppShell>
          </HealthVoiceScope>
        )
      case "type-energy-mood":
        return (
          <HealthVoiceScope>
            <HealthAppShell activeItemId="energy-mood" onOpenHelp={commonProps.onOpenHelp}>
              <div className="p-4 md:p-6"><EnergyMood {...commonProps} /></div>
            </HealthAppShell>
          </HealthVoiceScope>
        )
      case "type-health-portals":
        return (
          <HealthVoiceScope>
            <HealthAppShell activeItemId="health-portals" onOpenHelp={commonProps.onOpenHelp}>
              <div className="p-4 md:p-6"><HealthPortals {...commonProps} /></div>
            </HealthAppShell>
          </HealthVoiceScope>
        )
      case "type-doctors":
        return (
          <HealthVoiceScope>
            <HealthAppShell activeItemId="doctors" onOpenHelp={commonProps.onOpenHelp}>
              <Doctors {...commonProps} />
            </HealthAppShell>
          </HealthVoiceScope>
        )
      case "type-gdft":
        return (
          <div data-disable-scroll-to-top="true" className="h-full">
            <GdftShell {...commonProps} />
          </div>
        )
      case "type-social-security":
        return (
          <div className="h-full">
            <SocialSecurityApp {...commonProps} />
          </div>
        )
      case "type-app-dev-journal":
        return (
          <div className="h-full">
            <AppDevJournalShell key="journal" setActivePage={handleNavigate} theme={theme} initialOpenTracker={false} onOpenHelp={commonProps.onOpenHelp} />
          </div>
        )
      case "type-ag-tracker":
        return (
          <div className="h-full">
            <AppDevJournalShell key="ag-tracker" setActivePage={handleNavigate} theme={theme} initialOpenTracker={true} onOpenHelp={commonProps.onOpenHelp} />
          </div>
        )
      case "type-medical-snapshot":
      case "doctor-visit-hub":
      case "type-doctor-visit-hub":
      case "type-visit-hub-letters":
      case "type-visit-hub-referrals":
      case "type-visit-hub-questions":
      case "type-visit-hub-summary": {
        const sectionMap: Record<string, any> = {
          "type-medical-snapshot": "snapshot",
          "type-visit-hub-letters": "letters",
          "type-visit-hub-referrals": "referrals",
          "type-visit-hub-questions": "questions",
          "type-visit-hub-summary": "summary",
        }
        return (
          <HealthVoiceScope>
            <DoctorVisitHub
              initialSection={sectionMap[activePage]}
              onClose={() => smartBack("/?page=type-health-records&tab=dashboard")}
              onNavigateTab={(tab) => {
                router.push(`/?page=type-health-records&tab=${tab}`, { scroll: false })
              }}
              theme={theme}
            />
          </HealthVoiceScope>
        )
      }
      case "type-visit-hub-notes":
        return <HealthVoiceScope><HealthRecords key="type-visit-hub-notes" {...commonProps} initialTab="notes" /></HealthVoiceScope>
      case "type-medical":
        return (
          <HealthInsurance
            records={records}
            addItem={addItem}
            updateItem={updateItem}
            deleteItem={deleteItem}
            theme={theme}
            setActivePage={handleNavigate}
          />
        )
      case "type-logins":
        return <Passwords {...commonProps} initialCategoryFilter="Logins" />
      case "type-payment-cards":
        return <FinancialCards {...commonProps} />
      case "type-contacts":
        return <PersonalInfo {...commonProps} />
      case "type-addresses":
        return <Passwords {...commonProps} initialCategoryFilter="Addresses" />
      case "type-bank-accounts":
        return <Passwords {...commonProps} initialCategoryFilter="Bank Accounts" />
      case "type-drivers-licenses":
        return <Passwords {...commonProps} initialCategoryFilter="Driver's Licenses" />
      case "type-passports":
        return <Passwords {...commonProps} initialCategoryFilter="Passports" />
      case "type-identity-cards":
        return <Passwords {...commonProps} initialCategoryFilter="Identity Cards" />
      case "type-health-insurance":
        return (
          <HealthVoiceScope>
            <HealthAppShell activeItemId="health-insurance" onOpenHelp={commonProps.onOpenHelp}>
              <div className="p-4 md:p-6">
                <Passwords {...commonProps} initialCategoryFilter="Health Insurance" />
              </div>
            </HealthAppShell>
          </HealthVoiceScope>
        )

      // Vehicles
      case "type-vehicles":
        return <Vehicles {...commonProps} />
      case "type-vehicle-docs":
        return <VehicleDocs {...commonProps} />
      case "type-maintenance":
        return <MaintenanceLogs {...commonProps} />

      // Business
      case "type-business":
      case "type-clients":
        return <Business {...commonProps} />

      // Assets
      case "type-assets":
        return <Assets {...commonProps} />
      case "type-budget":
        return <BudgetManager {...commonProps} />
      case "type-bills":
        return <SmartBills {...commonProps} />

      // Digital Life
      case "type-digital-life":
      case "type-social":
      case "type-social-audit":
        return <DigitalLife {...commonProps} initialTab={activePage === "type-social-audit" ? "audit" : "dashboard"} />
      case "type-diary":
        return <Diary {...commonProps} />

      // Subscriptions
      case "type-subscriptions":
        return <Subscriptions records={records} addItem={addItem} updateItem={updateItem} deleteItem={deleteItem} theme={theme} onOpenHelp={commonProps.onOpenHelp} />


      // Knowledge
      case "type-knowledge":
        return <Knowledge {...commonProps} />

      // Media
      case "type-media":
        return <MediaVault {...commonProps} />

      // Travel
      case "type-travel":
        return <Travel {...commonProps} />

      // Contacts (Quick Tool)
      case "contacts":
        return (
          <ContactsApp
            onBack={handleBack}
            onOpenHelp={commonProps.onOpenHelp}
            setActivePage={handleNavigate}
          />
        )

      // ToDo (Quick Tool)
      case "todo":
        return (
          <TodoApp
            onBack={handleBack}
            onOpenHelp={commonProps.onOpenHelp}
            setActivePage={handleNavigate}
          />
        )

      // Home Automation (Quick Tool)
      case "home-automation":
        return (
          <HomeAutomationPage
            onOpenHelp={commonProps.onOpenHelp}
            onNavigate={(href) => {
              if (href.startsWith("/?page=")) {
                router.push(href)
              } else {
                handleNavigate(href)
              }
            }}
          />
        )

      case "memories":
        return (
          <ShowcaseGalleryPage
            page="memories"
            readOnly={!isAdmin && getAppAccess("memories") !== "full"}
            onBack={handleBack}
          />
        )

      case "paintings":
        return (
          <ShowcaseGalleryPage
            page="paintings"
            readOnly={!isAdmin && getAppAccess("paintings") !== "full"}
            onBack={handleBack}
          />
        )
      // type-passports is already handled below, keep it simple for now or override it.
      // If I want the Travel Hub to handle passports, I should move the router case up or remove the below one.
      // For now, I will let type-passports go to the specific list view as keys, unless the user clicks "Travel Hub".
      // But wait, in sidebar I used `type-passports` under Travel.
      // Let's redirect `type-passports` to `Travel` if we want the hub experience, OR keep it as a password list.
      // The user said "Travel & Mobility... Passport info".
      // I'll leave type-passports mapping to the Passwords list for now as it's consistent with existing behavior, 
      // For now, I will leave type-passports mapping to the Passwords list for now as it's consistent with existing behavior, 
      // but I'll add `type-travel` for the hub.

      // Goals
      case "type-goals":
        return <Goals {...commonProps} />
      case "type-habits":
        return <Goals {...commonProps} initialTab="habits" />
      case "type-tasks":
        return (
          <TodoApp
            onBack={handleBack}
            onOpenHelp={commonProps.onOpenHelp}
            setActivePage={handleNavigate}
          />
        )

      case "type-ssh-keys":
        return <Passwords {...commonProps} initialCategoryFilter="SSH Keys" />
      case "type-databases":
        return <Passwords {...commonProps} initialCategoryFilter="Databases" />
      case "type-servers":
        return <Passwords {...commonProps} initialCategoryFilter="Servers" />
      case "type-software-licenses":
        return <Passwords {...commonProps} initialCategoryFilter="Software Licenses" />
      case "type-secure-notes":
        return <SecureNotes {...commonProps} />
      case "type-sticky-notes":
        return <StickyNotes setActivePage={handleNavigate} />

      // Global Filters
      case "favorites":
        return <Passwords {...commonProps} showAllTypes={true} initialFavoriteFilter={true} />
      case "trash":
      case "deleted":
        return <Passwords {...commonProps} showAllTypes={true} initialArchivedFilter={true} />
      case "all-items":
      case "all":
        return <Passwords {...commonProps} showAllTypes={true} />

      default:
        // Handle Section Dashboards
        if (activePage.startsWith('section-')) {
          const sectionId = activePage.replace('section-', '')
          const section = sidebarSections.find(s => s.id === sectionId)
          if (section) {
            return (
              <SubDashboard
                section={section}
                records={records}
                setActivePage={handleNavigate}
                theme={theme}
                onOpenHelp={commonProps.onOpenHelp}
              />
            )
          }
        }

        return <PlaceholderPage title={activePage} />
    }
  }

  return (
    <ErrorBoundary>
      <div
        className={`flex flex-col h-screen overflow-hidden ${theme === "light" ? "bg-gray-100 text-gray-900" : "bg-[#1a1a1a] text-white"} ${isFullscreen ? 'overscroll-none select-none touch-pan-y' : ''}`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Global Header & Sidebar are hidden inside standalone apps (Health, GDFT, App Dev Journal, AG Tracker) */}
        {(() => {
          const hideGlobalChrome =
            isHealthAppPage(activePage) ||
            activePage === "passwords" ||
            activePage === "type-gdft" ||
            activePage === "type-app-dev-journal" ||
            activePage === "type-ag-tracker" ||
            activePage === "type-social-security" ||
            activePage === "secure-database" ||
            activePage === "calendar"
          return (
            <>
              {!hideGlobalChrome && (
                <Header
                  onLogout={handleLogout}
                  onLock={() => setIsLocked(true)}
                  toggleSidebar={() => setSidebarOpen(!sidebarOpen)}
                  onNavigate={handleNavigate}
                  onBack={handleBack}
                  theme={theme}
                  toggleTheme={toggleTheme}
                  activePage={activePage}
                  onOpenHelp={() => commonProps.onOpenHelp(activePage)}
                  onOpenSlhMenu={() => setSlhMenuOpen(true)}
                  isFullscreen={isFullscreen}
                  setIsFullscreen={setIsFullscreen}
                />
              )}
              <div className={`flex flex-1 overflow-hidden ${hideGlobalChrome ? "pt-0" : "pt-16"}`}>
                {/* Old global slide-out menu removed in all apps (Dashboard replaces it) */}
                <main id="main-scroll-container" className={`flex-1 overflow-y-auto custom-scrollbar h-full ${hideGlobalChrome || isFullscreen ? 'p-0 overscroll-contain' : 'p-4 md:p-6'}`}>
                  {renderActivePage()}
                </main>
              </div>
            </>
          )
        })()}
        <HelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} theme={theme} initialPageId={helpInitialPage || activePage} />
        <SlhMenuDrawer
          open={slhMenuOpen}
          onOpen={() => setSlhMenuOpen(true)}
          showEdgeHandle={!isLocked && Boolean(user)}
          onClose={() => setSlhMenuOpen(false)}
          activePage={activePage}
          lockedModules={new Set(Object.entries(securitySettings || {}).filter(([k, v]) => Boolean(v?.isLocked) && !unlockedModules.includes(k)).map(([k]) => k))}
          onNavigateHref={(href, itemId) => {
            const resolved = resolveNavigationTarget(itemId, { securitySettings, unlockedModules })
            const targetHref = resolved.status === "ok" && resolved.href ? resolved.href : href
            recordRecentPage(itemId)
            if (targetHref.startsWith("/?page=")) {
              const url = new URL(targetHref, window.location.origin)
              const pageParam = url.searchParams.get("page") || "dashboard"
              if (url.searchParams.get("tab") || url.searchParams.get("ssTab") || url.searchParams.get("view")) {
                router.push(targetHref)
              } else {
                handleNavigate(pageParam)
              }
            } else {
              router.push(targetHref)
            }
          }}
          onOpenHelp={() => commonProps.onOpenHelp(activePage)}
        />
        {isLocked && (
          <div className="fixed inset-0 z-[9999] overflow-y-auto bg-[#0F172A]">
            <Suspense fallback={
              <div className="min-h-screen flex items-center justify-center bg-[#0F172A] text-white">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
              </div>
            }>
              <Login isUnlockMode={true} />
            </Suspense>
          </div>
        )}
      </div>
    </ErrorBoundary>
  )
}

export default function Home() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <HomeContent />
    </Suspense>
  )
}

