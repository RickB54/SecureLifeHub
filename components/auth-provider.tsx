"use client"

import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react"
import { User, Session } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"
import { useRouter } from "next/navigation"
import {
    loadUserAccessControl,
    resetAccessControlCache,
    resolveAppAccess,
    type AppAccessLevel,
    type UserAccessSnapshot,
} from "@/lib/app-access-control"
import { migrateOwnerLocalStorageOnce, setActiveStorageUserId } from "@/lib/user-storage"
import { resetHealthStoreCache } from "@/lib/health-store"
import { resetPlanningStoreCache } from "@/lib/goals-store"
import { clearSharedCalendarCache } from "@/lib/calendar-section-config"
import { resetVitalsProfileCache } from "@/lib/vitalsProfile"
import { useNotesStore } from "@/store/notes"
import { ForcePasswordChangeScreen } from "@/components/security/force-password-change-screen"

interface AuthContextType {
    user: User | null
    session: Session | null
    loading: boolean
    isLocked: boolean
    timeLeft: number | null
    isAdmin: boolean
    mustChangePassword: boolean
    accessSnapshot: UserAccessSnapshot | null
    getAppAccess: (appId: string) => AppAccessLevel
    refreshAccessControl: () => Promise<void>
    setIsLocked: (locked: boolean) => void
    signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    session: null,
    loading: true,
    isLocked: false,
    timeLeft: null,
    isAdmin: false,
    mustChangePassword: false,
    accessSnapshot: null,
    getAppAccess: () => "none",
    refreshAccessControl: async () => { },
    setIsLocked: () => { },
    signOut: async () => { },
})

export const useAuth = () => {
    return useContext(AuthContext)
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null)
    const [session, setSession] = useState<Session | null>(null)
    const [loading, setLoading] = useState(true)
    const [isLocked, setIsLocked] = useState(false)
    const [timeLeft, setTimeLeft] = useState<number | null>(null)
    const [accessSnapshot, setAccessSnapshot] = useState<UserAccessSnapshot | null>(null)
    const router = useRouter()

    const mustChangePassword = Boolean(user?.app_metadata?.must_change_password)
    const prevUserIdRef = useRef<string | null>(null)

    // Load user role & app permissions ONCE per sign-in (cached; zero polling)
    // Also runs one-time admin-only legacy localStorage move for PRIMARY_OWNER_EMAIL.
    // Full page reload if the active user switches to a different user ID.
    useEffect(() => {
        if (!user?.id) {
            setActiveStorageUserId(null)
            resetAccessControlCache()
            resetHealthStoreCache()
            resetPlanningStoreCache()
            clearSharedCalendarCache()
            resetVitalsProfileCache()
            useNotesStore.setState({ notes: [], sections: [], notebooks: [], lastFetchedAt: 0, lastUserId: null })
            setAccessSnapshot(null)
            return
        }
        if (prevUserIdRef.current && prevUserIdRef.current !== user.id) {
            // Different user signed in on the same browser tab: wipe every in-memory cache & hard reload
            setActiveStorageUserId(user.id)
            resetAccessControlCache()
            resetHealthStoreCache()
            resetPlanningStoreCache()
            clearSharedCalendarCache()
            resetVitalsProfileCache()
            try { sessionStorage.clear() } catch {}
            window.dispatchEvent(new CustomEvent("slh-user-changed"))
            window.location.href = "/"
            return
        }
        prevUserIdRef.current = user.id
        setActiveStorageUserId(user.id)
        migrateOwnerLocalStorageOnce(user.id, user.email)
        let active = true
        loadUserAccessControl(user.id, user.email, mustChangePassword).then((snap) => {
            if (active) setAccessSnapshot(snap)
        })
        return () => {
            active = false
        }
    }, [user?.id, user?.email, mustChangePassword])

    const refreshAccessControl = useCallback(async () => {
        const { data } = await supabase.auth.getSession()
        const nextUser = data?.session?.user ?? null
        setSession(data?.session ?? null)
        setUser(nextUser)
        if (!nextUser?.id) {
            resetAccessControlCache()
            setAccessSnapshot(null)
            return
        }
        const nextMustChange = Boolean(nextUser.app_metadata?.must_change_password)
        const snap = await loadUserAccessControl(nextUser.id, nextUser.email, nextMustChange, true)
        setAccessSnapshot(snap)
    }, [])

    const getAppAccess = useCallback(
        (appId: string): AppAccessLevel => resolveAppAccess(accessSnapshot, appId),
        [accessSnapshot]
    )

    // Handle initial lock state and persistence
    useEffect(() => {
        const isCurrentlyLocked = localStorage.getItem('vault_locked') === 'true'
        setIsLocked(isCurrentlyLocked)
    }, [])

    const setLockedWithPersistence = (locked: boolean) => {
        setIsLocked(locked)
        if (locked) {
            localStorage.setItem('vault_locked', 'true')
        } else {
            localStorage.removeItem('vault_locked')
            // If we are unlocking and the current timeout is the test (5s), 
            // set it back to 5 minutes so the user has time to work.
            const saved = typeof window !== 'undefined' ? localStorage.getItem("auto_lock_timeout") : null
            if (saved === "0.0833") { // 5 seconds test value
                localStorage.setItem("auto_lock_timeout", "5")
                // Notify the rest of the app about the change
                window.dispatchEvent(new CustomEvent('autoLockTimeoutChanged', { detail: { timeout: 5 } }))
            }
        }
    }

    // Separate effect for Auto-lock Activity Listeners
    useEffect(() => {
        if (loading || isLocked) {
            setTimeLeft(null)
            return
        }

        let inactivityTimer: NodeJS.Timeout
        let countdownInterval: NodeJS.Timeout

        const getTimeoutDuration = () => {
            const saved = typeof window !== 'undefined' ? localStorage.getItem("auto_lock_timeout") : null
            if (saved === "0" || saved === "disabled") return null
            // Support fractional minutes (like 0.083 for 5 seconds)
            return (saved ? parseFloat(saved) : 15) * 60 * 1000
        }

        let currentLimit = getTimeoutDuration()
        let expiryTime = currentLimit ? Date.now() + currentLimit : null
        let isSuspended = false

        const resetTimer = () => {
            if (inactivityTimer) clearTimeout(inactivityTimer)
            if (countdownInterval) clearInterval(countdownInterval)
            
            if (currentLimit === null || isSuspended) {
                setTimeLeft(null)
                return
            }

            const playBeep = () => {
                try {
                    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
                    const oscillator = audioCtx.createOscillator();
                    const gainNode = audioCtx.createGain();

                    oscillator.connect(gainNode);
                    gainNode.connect(audioCtx.destination);

                    oscillator.type = 'sine';
                    oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); // A5
                    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
                    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

                    oscillator.start(audioCtx.currentTime);
                    oscillator.stop(audioCtx.currentTime + 0.5);
                } catch (e) {
                    console.warn("Audio beep failed", e);
                }
            };

            expiryTime = Date.now() + currentLimit
            
            // Start the auto-lock timer
            inactivityTimer = setTimeout(async () => {
                console.log("Vault auto-locked due to inactivity")
                playBeep();
                setLockedWithPersistence(true)
            }, currentLimit)

            // Start the visual countdown interval
            countdownInterval = setInterval(() => {
                if (expiryTime) {
                    const remaining = Math.max(0, Math.ceil((expiryTime - Date.now()) / 1000))
                    setTimeLeft(remaining)
                }
            }, 1000)
            
            // Initial set
            if (expiryTime) {
                setTimeLeft(Math.max(0, Math.ceil((expiryTime - Date.now()) / 1000)))
            }
        }

        const events = ['mousedown', 'keydown', 'touchstart', 'click']
        
        // Throttled activity handler for mousemove
        let lastActivity = Date.now()
        const handleActivity = () => {
            const now = Date.now()
            if (now - lastActivity < 1000) return // Throttled to 1s
            lastActivity = now
            resetTimer()
        }

        const handleTimeoutChange = (e: CustomEvent) => {
            if (e.detail?.timeout !== undefined) {
                const timeoutVal = e.detail.timeout
                if (timeoutVal === 0 || timeoutVal === "disabled") {
                    currentLimit = null
                } else {
                    currentLimit = parseFloat(timeoutVal) * 60 * 1000
                }
                resetTimer()
            }
        }

        const handleSuspend = () => {
            isSuspended = true;
            resetTimer();
        }
        
        const handleResume = () => {
            isSuspended = false;
            resetTimer();
        }

        events.forEach(event => window.addEventListener(event, handleActivity, { passive: true }))
        window.addEventListener('autoLockTimeoutChanged', handleTimeoutChange as EventListener)
        window.addEventListener('autoLockSuspend', handleSuspend)
        window.addEventListener('autoLockResume', handleResume)
        
        // Initial timer start
        resetTimer()

        return () => {
            if (inactivityTimer) clearTimeout(inactivityTimer)
            if (countdownInterval) clearInterval(countdownInterval)
            events.forEach(event => window.removeEventListener(event, handleActivity))
            window.removeEventListener('autoLockTimeoutChanged', handleTimeoutChange as EventListener)
            window.removeEventListener('autoLockSuspend', handleSuspend)
            window.removeEventListener('autoLockResume', handleResume)
        }
    }, [isLocked, loading])

    // Auth state listener
    useEffect(() => {
        let initialized = false
        const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
            console.log("Auth State Change:", event)
            if (event === 'SIGNED_OUT' || (event === 'TOKEN_REFRESHED' && !session)) {
                setSession(null)
                setUser(null)
                setIsLocked(false)
                localStorage.removeItem('vault_locked')
            } else {
                setSession(session)
                setUser(session?.user ?? null)
                if (event === 'SIGNED_IN') {
                    setLockedWithPersistence(false)
                }
                if (event === 'PASSWORD_RECOVERY') {
                    setLockedWithPersistence(true)
                }
            }
            if (!initialized) { initialized = true; setLoading(false) }
        })

        const initSession = async () => {
            try {
                const { data: { session: currentSession }, error } = await supabase.auth.getSession()
                if (error) {
                    const msg = error.message || ""
                    if (
                        msg.includes("Refresh Token Not Found") ||
                        msg.includes("Invalid Refresh Token") ||
                        msg.includes("invalid_refresh_token") ||
                        msg.includes("Already Used")
                    ) {
                        console.warn("Auth session expired or already rotated, clearing local session:", msg)
                        await supabase.auth.signOut({ scope: "local" }).catch(() => {})
                    }
                }
                if (!initialized) {
                    setSession(currentSession)
                    setUser(currentSession?.user ?? null)
                    setLoading(false)
                    initialized = true
                }
            } catch (err: any) {
                const msg = err?.message || ""
                if (
                    msg.includes("Refresh Token") ||
                    msg.includes("Already Used") ||
                    msg.includes("invalid_refresh_token")
                ) {
                    console.warn("Caught stale refresh token error, clearing local session:", msg)
                    await supabase.auth.signOut({ scope: "local" }).catch(() => {})
                    setSession(null)
                    setUser(null)
                }
                setLoading(false)
                initialized = true
            }
        }
        initSession()

        return () => {
            listener.subscription.unsubscribe()
        }
    }, [])

    const clearTransientSessionState = () => {
        setActiveStorageUserId(null)
        resetAccessControlCache()
        resetHealthStoreCache()
        resetPlanningStoreCache()
        clearSharedCalendarCache()
        resetVitalsProfileCache()
        setAccessSnapshot(null)
        if (typeof window !== "undefined") {
            // Clear all sessionStorage caches (never touches user-scoped localStorage data)
            try {
                sessionStorage.clear()
            } catch {}
            window.dispatchEvent(new CustomEvent("slh-user-changed"))
        }
    }

    const signOut = async () => {
        // Optional: notify installed Chrome Extension to lock if user enabled "When I sign out of the website, also lock the extension"
        if (typeof window !== "undefined" && user?.id) {
            try {
                const lockOnSignOut = localStorage.getItem(`u:${user.id}:slh_ext_signout_locks`) === "true"
                if (lockOnSignOut) {
                    window.postMessage({ type: "SLH_WEB_SIGNED_OUT" }, window.location.origin)
                }
            } catch {}
        }
        setLockedWithPersistence(false)
        prevUserIdRef.current = null
        clearTransientSessionState()
        try {
            await supabase.auth.signOut({ scope: "local" })
        } catch {}
        try {
            await supabase.auth.signOut()
        } catch {}
        if (typeof window !== "undefined") {
            // Ensure Supabase auth token keys are always cleared even if offline/network failed
            try {
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i)
                    if (k && /^sb-.*-auth-token/.test(k)) {
                        localStorage.removeItem(k)
                    }
                }
            } catch {}
        }
        setUser(null)
        setSession(null)
        if (typeof window !== "undefined") {
            // Full page reload guarantees zero module-level caches survive sign-out
            window.location.href = "/"
        } else {
            router.refresh()
        }
    }

    // Website -> Chrome Extension one-time sign-in bridge & web status responder (exact same origin only)
    const extBridgeTriggeredRef = useRef<string | null>(null)
    useEffect(() => {
        if (typeof window === "undefined") return

        const onMessage = async (event: MessageEvent) => {
            if (event.source !== window || event.origin !== window.location.origin) return
            const data = event.data
            if (!data || typeof data !== "object") return

            if (data.type === "SLH_EXT_CHECK_WEB_STATUS") {
                window.postMessage(
                    {
                        type: "SLH_WEB_STATUS_RESPONSE",
                        signedIn: Boolean(user && !isLocked && !mustChangePassword),
                        uid: user?.id || null,
                        email: user?.email || null,
                    },
                    window.location.origin
                )
                return
            }

            if (data.type === "SLH_EXT_NEEDS_SIGNIN") {
                if (!user?.id || !session?.access_token || isLocked || mustChangePassword) return
                let autoEnabled = true
                try {
                    const stored = localStorage.getItem(`u:${user.id}:slh_ext_auto_signin`)
                    if (stored === "false") autoEnabled = false
                } catch {}
                if (!autoEnabled) return
                if (extBridgeTriggeredRef.current === user.id && !data.force) return
                extBridgeTriggeredRef.current = user.id

                try {
                    const resp = await fetch("/api/auth/extension-handoff", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${session.access_token}`,
                        },
                        body: JSON.stringify({ mode: "web_to_ext" }),
                    })
                    if (!resp.ok) return
                    const json = await resp.json().catch(() => null)
                    if (json?.ok && json.tokenHash && json.uid) {
                        window.postMessage(
                            {
                                type: "SLH_WEB_TO_EXT_TOKEN",
                                tokenHash: json.tokenHash,
                                uid: json.uid,
                                email: json.email || user.email || "",
                            },
                            window.location.origin
                        )
                    }
                } catch {
                    // Fail silently — extension remains independently usable
                }
            }
        }

        window.addEventListener("message", onMessage)

        // When user is signed in and auto-sign-in is enabled, ping the extension once
        if (user?.id && session?.access_token && !isLocked && !mustChangePassword) {
            let autoEnabled = true
            try {
                const stored = localStorage.getItem(`u:${user.id}:slh_ext_auto_signin`)
                if (stored === "false") autoEnabled = false
            } catch {}
            if (autoEnabled) {
                window.postMessage(
                    {
                        type: "SLH_WEB_AUTH_PING",
                        uid: user.id,
                        email: user.email || "",
                    },
                    window.location.origin
                )
            }
        } else {
            extBridgeTriggeredRef.current = null
        }

        return () => {
            window.removeEventListener("message", onMessage)
        }
    }, [user?.id, user?.email, session?.access_token, isLocked, mustChangePassword])

    const value = {
        session,
        user,
        loading,
        isLocked,
        timeLeft,
        isAdmin: Boolean(accessSnapshot?.isAdmin),
        mustChangePassword,
        accessSnapshot,
        getAppAccess,
        refreshAccessControl,
        setIsLocked: setLockedWithPersistence,
        signOut,
    }

    return (
        <AuthContext.Provider value={value}>
            {!loading && user && mustChangePassword ? (
                <ForcePasswordChangeScreen
                    email={user.email}
                    onComplete={refreshAccessControl}
                    onSignOut={signOut}
                />
            ) : (
                children
            )}
        </AuthContext.Provider>
    )
}
