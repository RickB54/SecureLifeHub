"use client"

import React, { Suspense, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import DoctorVisitHub from "@/components/doctor-visit-hub/DoctorVisitHub"
import { VisitModeScreen } from "@/components/doctor-visit-hub/VisitModeScreen"
import { HealthAppShell } from "@/components/health-ui/health-app-shell"
import { HealthVoiceScope } from "@/components/health-ui/health-voice-scope"
import { VisitHubSectionId } from "@/components/doctor-visit-hub/doctor-visit-types"
import PinAuthScreen from "@/components/security/pin-auth-screen"
import { ensurePinReset1234 } from "@/lib/pin-security"
import {
  useSmartBack,
  HEALTH_PREV_BEFORE_VISIT_KEY,
  stripTransientModalParams,
} from "@/hooks/use-smart-back"
import { useAuth } from "@/components/auth-provider"
import { recordPageVisit } from "@/lib/recent-visits"
import {
  HEALTH_HUB_LAST_PAGE_LS_KEY,
  useHealthHubSettings,
} from "@/lib/health-hub-settings"
import { VISIT_LAST_VIEW_LS_KEY } from "@/lib/visit-sections-registry"

const DEFAULT_VISIT_SCREEN_KEY = "slh_default_visit_screen_v1"

function DoctorVisitHubContent() {
  const { user } = useAuth()
  const { settings: hubSettings } = useHealthHubSettings(user?.id)
  const router = useRouter()
  const searchParams = useSearchParams()
  const sectionParam = searchParams.get("section") as VisitHubSectionId | null
  const viewParam = searchParams.get("view") as "visit_mode" | "classic" | null
  const issueParam = searchParams.get("issue") || undefined
  const visitParam = searchParams.get("visit") || undefined
  const [sharedVisitId, setSharedVisitId] = useState<string>(visitParam || "auto")
  const { smartBack } = useSmartBack()

  useEffect(() => {
    if (typeof window === "undefined") return
    const label = sectionParam
      ? `Doctor Visit Hub · ${sectionParam.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}`
      : "Doctor Visit Hub"
    recordPageVisit("doctor-visit-hub", label, window.location.pathname + window.location.search)
  }, [sectionParam, viewParam])

  const handleLeaveVisitHub = () => {
    const target = hubSettings.startup.visitHubExitTarget || "previous"
    if (target === "dashboard") {
      router.push("/?page=type-health-records&tab=dashboard")
      return
    }
    if (target === "appointments") {
      router.push("/?page=type-health-records&tab=appointments")
      return
    }
    if (target === "slh_dashboard") {
      router.push("/?page=dashboard")
      return
    }
    if (target === "last") {
      try {
        const last = localStorage.getItem(HEALTH_HUB_LAST_PAGE_LS_KEY)
        if (last) {
          router.push(`/?page=type-health-records&tab=${encodeURIComponent(last)}`)
          return
        }
      } catch {}
      router.push("/?page=type-health-records&tab=dashboard")
      return
    }
    // Default: "previous" — return to the exact Health page the user came from (with modal params stripped)
    try {
      const prev = sessionStorage.getItem(HEALTH_PREV_BEFORE_VISIT_KEY)
      if (prev) {
        const cleanPrev = stripTransientModalParams(prev)
        if (cleanPrev && !cleanPrev.startsWith("/doctor-visit-hub")) {
          router.push(cleanPrev)
          return
        }
      }
    } catch {}
    smartBack("/?page=type-health-records&tab=dashboard")
  }

  const [defaultVisitScreen, setDefaultVisitScreen] = useState<"visit_mode" | "classic">("visit_mode")
  const [activeView, setActiveView] = useState<"visit_mode" | "classic">(
    sectionParam ? "classic" : viewParam === "classic" ? "classic" : "visit_mode"
  )
  const [classicSection, setClassicSection] = useState<VisitHubSectionId | undefined>(
    sectionParam || undefined
  )

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DEFAULT_VISIT_SCREEN_KEY) as "visit_mode" | "classic" | null
      const lastUsed = localStorage.getItem(VISIT_LAST_VIEW_LS_KEY) as "visit_mode" | "classic" | null
      if (saved === "visit_mode" || saved === "classic") {
        setDefaultVisitScreen(saved)
      }
      if (!sectionParam && !viewParam) {
        if (lastUsed === "visit_mode" || lastUsed === "classic") {
          setActiveView(lastUsed)
        } else if (saved === "visit_mode" || saved === "classic") {
          setActiveView(saved)
        }
      }
    } catch {
      // ignore
    }
  }, [sectionParam, viewParam])

  const switchView = (next: "visit_mode" | "classic", sec?: VisitHubSectionId) => {
    if (sec) setClassicSection(sec)
    setActiveView(next)
    try {
      localStorage.setItem(VISIT_LAST_VIEW_LS_KEY, next)
    } catch {}
  }

  const handleChangeDefaultVisitScreen = (val: "visit_mode" | "classic") => {
    setDefaultVisitScreen(val)
    try {
      localStorage.setItem(DEFAULT_VISIT_SCREEN_KEY, val)
    } catch {
      // ignore
    }
  }

  const [isUnlocked, setIsUnlocked] = useState<boolean>(true)
  const [lockPin, setLockPin] = useState<string>("1234")
  const [isLocked, setIsLocked] = useState<boolean>(false)

  useEffect(() => {
    try {
      ensurePinReset1234()
      const raw = localStorage.getItem("hub_security_settings")
      if (raw) {
        const settings = JSON.parse(raw)
        const healthLock = settings["type-health-records"]
        if (healthLock?.isLocked) {
          setIsLocked(true)
          setLockPin(healthLock.pin || "1234")
          if (sessionStorage.getItem("slh_unlocked_type-health-records") === "true") {
            setIsUnlocked(true)
          } else {
            setIsUnlocked(false)
          }
        } else {
          setIsLocked(false)
          setIsUnlocked(true)
        }
      }
    } catch (e) {
      // ignore
    }
  }, [])

  if (isLocked && !isUnlocked) {
    return (
      <PinAuthScreen
        moduleName="Health Records"
        hashedPin={lockPin}
        theme="dark"
        onSuccess={() => {
          setIsUnlocked(true)
          try {
            sessionStorage.setItem("slh_unlocked_type-health-records", "true")
          } catch (e) {}
        }}
        onCancel={() => {
          router.replace("/?page=dashboard")
        }}
      />
    )
  }

  return (
    <main className="w-full h-screen bg-slate-950 overflow-hidden">
      <HealthVoiceScope>
        <HealthAppShell
          activeItemId={activeView === "visit_mode" ? "visit-mode" : (classicSection || sectionParam || "classic-visit-hub")}
          pageTitle={activeView === "visit_mode" ? "Visit Mode" : "Doctor Visit Hub"}
          defaultSettingsSection="visit-hub"
        >
          {activeView === "visit_mode" ? (
            <VisitModeScreen
              initialVisitId={sharedVisitId}
              onVisitIdChange={setSharedVisitId}
              onExit={handleLeaveVisitHub}
              onSwitchToClassic={(sec) => {
                switchView("classic", (sec as VisitHubSectionId) || undefined)
              }}
              defaultVisitScreen={defaultVisitScreen}
              onChangeDefaultVisitScreen={handleChangeDefaultVisitScreen}
            />
          ) : (
            <DoctorVisitHub
              initialSection={classicSection || sectionParam || undefined}
              initialIssueId={issueParam}
              sharedVisitId={sharedVisitId}
              onSharedVisitIdChange={setSharedVisitId}
              onClose={handleLeaveVisitHub}
              onSwitchToVisitMode={() => switchView("visit_mode")}
              onNavigateTab={(tab) => {
                router.push(`/?page=type-health-records&tab=${tab}`)
              }}
              theme="dark"
            />
          )}
        </HealthAppShell>
      </HealthVoiceScope>
    </main>
  )
}

export default function DoctorVisitHubPage() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-slate-950" />}>
      <DoctorVisitHubContent />
    </Suspense>
  )
}
