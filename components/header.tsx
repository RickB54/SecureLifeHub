"use client"

import { useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Lock, Clock, Moon, Sun, User, Menu, ChevronDown, ArrowLeft, Settings, Maximize, Minimize, HelpCircle, Shield, LayoutDashboard, Star } from "lucide-react"
import { HealthTooltip } from "./health-ui/health-tooltip"
import { useUnifiedFavorites } from "@/lib/dashboard-settings"
import { resolveCurrentPageFavoriteId } from "@/lib/favoritable-pages"

import { useAuth } from "./auth-provider"
import { isAdminPanelEmail } from "@/lib/admin-activity-tracker"
import Logo from "./logo"
import { useLogoTapAction } from "@/lib/appearance-settings"

interface HeaderProps {
  onLogout: () => void
  onLock: () => void
  toggleSidebar: () => void
  onNavigate: (page: string) => void
  onBack: () => void
  theme: string
  toggleTheme: () => void
  activePage: string
  onOpenHelp: () => void
  onOpenSlhMenu?: () => void
  isFullscreen: boolean
  setIsFullscreen: (val: boolean) => void
}

export default function Header({ 
  onLogout, 
  onLock, 
  toggleSidebar, 
  onNavigate, 
  onBack, 
  theme, 
  toggleTheme, 
  activePage, 
  onOpenHelp,
  onOpenSlhMenu,
  isFullscreen,
  setIsFullscreen
}: HeaderProps) {
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [logoTapAction] = useLogoTapAction()
  const { user, timeLeft } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const isOwnerAdmin = isAdminPanelEmail(user?.email)
  const isOnAdminPage = pathname === "/admin"
  const { isFavorite, toggleFavorite } = useUnifiedFavorites(user?.id)
  const currentFavId = resolveCurrentPageFavoriteId(activePage)
  const currentIsFav = isFavorite(currentFavId)

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const toggleFullscreen = () => {
    const newState = !isFullscreen;
    setIsFullscreen(newState)
    
    // Hardware-level fullscreen for better immersion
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
  }

  // Get display name from user metadata or fallback to email username
  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || "User"
  const email = user?.email || "No email"

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-[60] border-b backdrop-blur-md ${
        theme === "light" ? "bg-white/95 border-gray-200 shadow-sm" : "bg-slate-950/95 border-white/10 shadow-md"
      }`}
    >
      <div className="flex items-center justify-between gap-1 md:gap-2 px-1.5 sm:px-4 py-2 md:py-2.5 flex-nowrap">
        <div className="flex items-center gap-1 md:gap-1.5 shrink-0">

          <HealthTooltip content="Back to previous page">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to previous page"
              className={`min-h-[34px] min-w-[34px] md:min-h-[38px] md:min-w-[38px] px-1.5 md:px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer ${
                theme === "light"
                  ? "bg-gray-100 hover:bg-gray-200 border-gray-300 text-gray-800"
                  : "bg-white/5 hover:bg-white/10 border-white/15 text-gray-100 hover:text-white"
              }`}
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline">Back</span>
            </button>
          </HealthTooltip>

          {activePage !== "dashboard" && (
            <HealthTooltip content="Go directly to SLH Dashboard">
              <button
                type="button"
                data-header-dashboard-btn="true"
                onClick={() => onNavigate("dashboard")}
                aria-label="Dashboard"
                className={`h-9 w-9 min-h-[36px] min-w-[36px] md:w-auto md:min-h-[38px] md:px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                  theme === "light"
                    ? "bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700"
                    : "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/35 text-cyan-200 hover:text-white"
                }`}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">Dashboard</span>
              </button>
            </HealthTooltip>
          )}

          {currentFavId && (
            <div className="hidden md:inline-flex shrink-0">
              <HealthTooltip content={currentIsFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}>
                <button
                  type="button"
                  onClick={() => toggleFavorite(currentFavId)}
                  title={currentIsFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}
                  aria-label={currentIsFav ? "Remove from dashboard favorites" : "Add to dashboard favorites"}
                  className={`mr-2 min-h-[38px] min-w-[38px] rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    currentIsFav
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                      : theme === "light"
                        ? "bg-gray-100 hover:bg-gray-200 border-gray-300 text-gray-600"
                        : "bg-white/5 hover:bg-white/10 border-white/15 text-gray-300 hover:text-amber-300"
                  }`}
                >
                  <Star className={`h-4 w-4 ${currentIsFav ? "fill-amber-400 text-amber-400" : ""}`} />
                </button>
              </HealthTooltip>
            </div>
          )}

          <div className="flex items-center gap-1 md:gap-2 shrink-0">
            <HealthTooltip content={logoTapAction === "dashboard" ? "Return to SLH Dashboard" : "Open SLH menu"}>
              <button
                type="button"
                onClick={() => {
                  if (logoTapAction === "menu" && onOpenSlhMenu) {
                    onOpenSlhMenu()
                  } else {
                    onNavigate("dashboard")
                  }
                }}
                className="flex items-center cursor-pointer text-left shrink-0"
                aria-label={logoTapAction === "dashboard" ? "Go to Secure Life Hub Dashboard" : "Open SLH menu"}
              >
                <Logo
                  size="sm"
                  className="md:mr-2"
                  showText={false}
                />
                <h1 className={`text-lg md:text-xl font-bold ${theme === "light" ? "text-gray-800" : "text-white"} transition-all duration-300 hidden md:block`}>
                  Secure Life Hub
                </h1>
              </button>
            </HealthTooltip>

            {/* Auto-lock countdown timer — compact, icon hidden on phone (<768px) */}
            {timeLeft !== null && timeLeft > 0 && (
              <div
                data-header-session-timer="true"
                className={`flex items-center gap-1 px-1.5 md:px-2 py-0.5 md:py-1 rounded-lg border shrink-0 ${timeLeft < 60 ? 'bg-red-500/10 border-red-500/20 text-red-500 animate-pulse' : 'bg-blue-500/10 border-blue-500/20 text-blue-400'} transition-all duration-300 cursor-pointer hover:bg-opacity-20`}
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('mousedown')); // Reset timer on click
                }}
                title="Auto-lock Timer (Click to extend)"
              >
                <Clock className="hidden md:block h-3 w-3 shrink-0" />
                <div className="flex items-center md:flex-col md:items-start leading-none">
                  <span className="hidden md:inline text-[9px] font-black uppercase tracking-wider opacity-70">Lock</span>
                  <span className="text-[10px] md:text-[11px] font-mono font-bold tabular-nums">{formatTime(timeLeft)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1.5 md:gap-4 min-w-0 justify-end">
          {isOwnerAdmin && (
            <button
              type="button"
              onClick={() => router.push("/admin")}
              aria-label="Admin"
              title="Admin Page"
              className={`flex items-center gap-1 p-1 md:px-2 md:py-1.5 rounded-xl transition-all shrink-0 cursor-pointer ${
                isOnAdminPage
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                  : theme === "light"
                    ? "text-gray-700 hover:bg-emerald-50 hover:text-emerald-700"
                    : "text-emerald-300 hover:bg-emerald-500/10 hover:text-emerald-200"
              }`}
            >
              <Shield className="h-4 w-4 md:h-5 md:w-5" />
              <span className="text-xs font-bold hidden md:inline">Admin</span>
            </button>
          )}
          <button
            onClick={onOpenHelp}
            className={`flex items-center gap-1 p-1 md:px-2 md:py-1.5 rounded-xl transition-all shrink-0 ${theme === "light" ? "text-gray-600 hover:bg-blue-50 hover:text-blue-600" : "text-gray-300 hover:bg-blue-500/10 hover:text-blue-400"}`}
            aria-label="Help"
            title="App Manual & Help"
          >
            <HelpCircle className="h-4 w-4 md:h-5 md:w-5" />
            <span className="text-xs font-bold hidden md:inline">Help</span>
          </button>
          <button
            onClick={() => onNavigate("settings")}
            className={`p-1 shrink-0 ${theme === "light" ? "text-gray-800 hover:text-[#007bff]" : "text-white hover:text-[#007bff]"}`}
            aria-label="Settings"
          >
            <Settings className="h-4 w-4 md:h-5 md:w-5" />
          </button>
          <button
            onClick={toggleFullscreen}
            className={`p-1 shrink-0 ${theme === "light" ? "text-gray-800 hover:text-[#007bff]" : "text-white hover:text-[#007bff]"}`}
            aria-label="Toggle Full Screen"
          >
            {isFullscreen ? <Minimize className="h-4 w-4 md:h-5 md:w-5" /> : <Maximize className="h-4 w-4 md:h-5 md:w-5" />}
          </button>

          <div className="relative min-w-0 shrink">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className={`flex items-center gap-1 min-w-0 max-w-full ${theme === "light" ? "text-gray-800 hover:text-[#007bff]" : "text-white hover:text-[#007bff]"}`}
            >
              <div className="bg-purple-600 rounded-full p-1 shrink-0">
                <User className="h-3.5 w-3.5 md:h-4 md:w-4 text-white" />
              </div>
              <div className="flex flex-col items-start min-w-0 leading-none overflow-hidden">
                <span className="text-[10px] md:text-xs font-black truncate max-w-[46px] min-[390px]:max-w-[66px] min-[412px]:max-w-[82px] md:max-w-[120px]">{displayName}</span>
                <span className="text-[9px] font-bold text-blue-400 opacity-100 truncate max-w-[46px] min-[390px]:max-w-[66px] min-[412px]:max-w-[82px] md:max-w-[120px]">{email}</span>
              </div>
              <ChevronDown className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" />
            </button>
            
            
            {userMenuOpen && (
              <div
                className={`absolute right-0 mt-2 w-48 ${theme === "light" ? "bg-white shadow-xl border border-gray-100" : "bg-[#1a1a1a] shadow-2xl border border-white/5"} rounded-xl py-2 z-50`}
              >
                <div className="px-4 py-3 border-b border-gray-100 dark:border-white/10 mb-1">
                  <p className="text-sm font-black text-white truncate">{displayName}</p>
                  <p className="text-[11px] text-blue-400 font-bold break-all opacity-90">{email}</p>
                </div>
                <button
                  onClick={() => {
                    setUserMenuOpen(false)
                    onNavigate("user-settings")
                  }}
                  className={`w-full text-left px-4 py-2 text-sm font-medium ${theme === 'light' ? 'hover:bg-gray-100 text-gray-700' : 'hover:bg-white/5 text-gray-300'}`}
                >
                  Account Settings
                </button>
                <button
                  onClick={() => {
                    setUserMenuOpen(false)
                    onNavigate("settings")
                  }}
                  className={`w-full text-left px-4 py-2 text-sm font-medium ${theme === 'light' ? 'hover:bg-gray-100 text-gray-700' : 'hover:bg-white/5 text-gray-300'}`}
                >
                  Hub Settings
                </button>
                <button
                  onClick={() => {
                    setUserMenuOpen(false)
                    onLock()
                  }}
                  className={`w-full text-left px-4 py-2 text-sm font-bold text-blue-500 hover:bg-blue-500/10 transition-colors flex items-center gap-2`}
                >
                  <Lock className="h-4 w-4" /> Lock Vault
                </button>
                <button
                  onClick={() => {
                    setUserMenuOpen(false)
                    onLogout()
                  }}
                  className={`w-full text-left px-4 py-2 text-sm font-bold text-red-500 hover:bg-red-500/10 transition-colors`}
                >
                  Log Out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
