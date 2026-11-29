import { MemoryRouter, Routes, Route, useNavigate, useLocation } from "react-router-dom"
import NavBar from "./NavBar"
import Index from "./pages/Index"
import NotFound from "./pages/NotFound"

import { ArrowLeft, Maximize2, Minimize2, Hospital } from "lucide-react"
import { CalendarShortcut } from "@/components/calendar-shortcut"
import { useState, useRef, useEffect } from "react"
import Exercises from "./pages/Exercises"
import Workout from "./pages/Workout"
import Stats from "./pages/Stats"
import HealthDashboard from "./pages/HealthDashboard"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TooltipProvider } from "@/components/gdft/components/ui/tooltip"
import { SettingsProvider } from "@/components/gdft/contexts/SettingsContext"
import { ExerciseProvider } from "@/components/gdft/contexts/ExerciseContext"
import { WorkoutProvider } from "@/components/gdft/contexts/WorkoutContext"
import { WorkoutReminderSystem } from "@/components/gdft/components/WorkoutReminderSystem"
import ScrollToTop from "@/components/gdft/components/layout/ScrollToTop"
import { Toaster } from "@/components/gdft/components/ui/toaster"
import { Toaster as Sonner } from "@/components/gdft/components/ui/sonner"
import { toast } from "sonner"
import ScrollToTopButton from "@/components/gdft/components/ui/ScrollToTopButton"

import CreateExercise from "./pages/CreateExercise"
import CreateWorkout from "./pages/CreateWorkout"
import Calendar from "./pages/Calendar"
import MyCalendar from "./pages/MyCalendar"
import CustomPlans from "./pages/CustomPlans"
import BodyMetricsPage from "./pages/BodyMetricsPage"
import SecondHealthMetricsPage from "./pages/2ndHealthMetrics"
import DataMetricsReport from "./pages/DataMetricsReport"
import BenchmarkData from "./pages/BenchmarkData"
import GenerateWorkoutPlan from "./pages/GenerateWorkoutPlan"
import SmartwatchTrends from "./pages/SmartwatchTrends"
import SettingsPage from "./pages/Settings"
import ExercisePositionManager from "./pages/ExercisePositionManager"

const queryClient = new QueryClient();

// Back navigation controller for Android hardware back button
function GdftBackInterceptor({ onExitRequested }: { onExitRequested: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentPathRef = useRef(location.pathname);

  useEffect(() => {
    currentPathRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    // Push dummy history entry when GDFT is active so popstate triggers on hardware back
    window.history.pushState({ gdft: true }, "");

    const handlePopState = () => {
      const currentPath = currentPathRef.current;
      
      if (currentPath !== "/") {
        // Sub-page: Navigate back 1 step within GDFT's MemoryRouter history
        navigate(-1);
        // Re-push history entry to intercept subsequent back press
        window.history.pushState({ gdft: true }, "");
      } else {
        // Home page (/): Trigger Exit Confirmation Dialog
        onExitRequested();
        // Re-push history entry so next press is also intercepted if user stays
        window.history.pushState({ gdft: true }, "");
      }
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [navigate, onExitRequested]);

  return null;
}

export default function GdftShell({ setActivePage, theme }: any) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showExitDialog, setShowExitDialog] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch((err) => {
        console.warn("Fullscreen request error:", err);
      });
    } else {
      document.exitFullscreen?.().catch((err) => {
        console.warn("Exit fullscreen error:", err);
      });
    }
  };

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <SettingsProvider>
          <ExerciseProvider>
            <WorkoutProvider>
              <MemoryRouter>
                <GdftBackInterceptor onExitRequested={() => setShowExitDialog(true)} />
                <WorkoutReminderSystem />
                <ScrollToTop />
                <div className={`flex flex-col h-full rounded-2xl overflow-hidden shadow-2xl relative ${theme === 'light' ? 'bg-white text-gray-900' : 'bg-gym-darker text-white border border-white/10'}`}>
                  
                  {/* Main GDFT App Container */}
                  <div className="flex flex-col h-full bg-gym-darker text-white">
                    {/* Gdft Top Header Bar */}
                    <header className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-gym-darker z-30 shrink-0 select-none">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setShowExitDialog(true)}
                          className="flex items-center gap-1.5 text-xs font-bold text-red-400 hover:text-red-300 px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 transition-colors"
                          title="Exit GDFT and return to SecureLifeHub Dashboard"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span className="tracking-wide uppercase">EXIT GDFT</span>
                        </button>
                        <button
                          onClick={() => {
                            if (typeof window !== "undefined") {
                              localStorage.setItem("slh-health-target-tab", "dashboard")
                            }
                            if (setActivePage) {
                              setActivePage("type-health-records")
                            } else if (typeof window !== "undefined") {
                              window.location.href = "/?page=type-health-records"
                            }
                          }}
                          className="flex items-center gap-1.5 text-xs font-bold text-slate-200 hover:text-white px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
                          title="Back to Health Hub Overview"
                        >
                          <Hospital className="h-3.5 w-3.5 text-rose-400" />
                          <span className="tracking-wide uppercase hidden xs:inline sm:inline">Health Hub</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black tracking-widest text-gym-blue uppercase">GymDay Fit</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <CalendarShortcut section="fitness" fromLabel="Gym Day Fit Tracker" compact />
                        <button
                          onClick={toggleFullscreen}
                          className="flex items-center gap-1.5 text-xs font-semibold text-gray-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                          title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen (hides Android navigation and Chrome address bar)"}
                          aria-label="Toggle Fullscreen"
                        >
                          {isFullscreen ? (
                            <>
                              <Minimize2 className="h-4 w-4 text-gym-blue" />
                              <span className="hidden sm:inline">Exit Fullscreen</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="h-4 w-4" />
                              <span className="hidden sm:inline">Fullscreen</span>
                            </>
                          )}
                        </button>
                      </div>
                    </header>

                    <main id="gdft-main-scroll" className="flex-grow overflow-y-auto container mx-auto px-4 py-2 md:py-4 pb-20">
                      <Routes>
                        <Route path="/" element={<Index />} />
                        <Route path="/exercises" element={<Exercises />} />
                        <Route path="/create-exercise" element={<CreateExercise />} />
                        <Route path="/create-workout" element={<CreateWorkout />} />
                        <Route path="/workout" element={<Workout />} />
                        <Route path="/stats" element={<Stats />} />
                        <Route path="/calendar" element={<Calendar />} />
                        <Route path="/my-calendar" element={<MyCalendar />} />
                        <Route path="/custom-plans" element={<CustomPlans />} />
                        <Route path="/body-metrics" element={<BodyMetricsPage />} />
                        <Route path="/2nd-health-metrics" element={<SecondHealthMetricsPage />} />
                        <Route path="/data-metrics-report" element={<DataMetricsReport />} />
                        <Route path="/benchmark-data" element={<BenchmarkData />} />
                        <Route path="/generate-plan" element={<GenerateWorkoutPlan />} />
                        <Route path="/health-dashboard" element={<HealthDashboard />} />
                        <Route path="/health-trends" element={<SmartwatchTrends />} />
                        <Route path="/settings" element={<SettingsPage />} />
                        <Route path="/admin/exercise-images" element={<ExercisePositionManager />} />
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </main>
                    
                    <div className="mt-auto relative z-50">
                      <NavBar />
                    </div>
                  </div>
                </div>

                {/* ── EXIT GDFT CONFIRMATION DIALOG ── */}
                {showExitDialog && (
                  <>
                    {/* Backdrop */}
                    <div 
                      className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
                      onClick={() => setShowExitDialog(false)}
                    />
                    {/* Centered Modal */}
                    <div 
                      className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[201] w-[90vw] max-w-sm rounded-2xl border border-white/10 p-6 shadow-2xl animate-in zoom-in-95 duration-150"
                      style={{ background: 'linear-gradient(180deg, #0f172a 0%, #080d1a 100%)', boxShadow: '0 10px 40px -10px rgba(0,0,0,0.8), 0 0 20px rgba(239,68,68,0.15)' }}
                    >
                      <div className="flex flex-col items-center text-center">
                        <div className="h-12 w-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-3">
                          <ArrowLeft className="h-6 w-6 text-red-400" />
                        </div>
                        <h3 className="text-xl font-black italic tracking-tight text-white uppercase">
                          Exit GymDay Fit?
                        </h3>
                        <p className="text-xs text-gray-400 mt-1 mb-6">
                          You'll return to Secure Life Hub
                        </p>

                        <div className="grid grid-cols-2 gap-3 w-full">
                          <button
                            type="button"
                            onClick={() => setShowExitDialog(false)}
                            className="py-2.5 px-4 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white font-bold text-xs uppercase tracking-wider transition-colors"
                          >
                            Stay
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowExitDialog(false);
                              if (setActivePage) setActivePage("dashboard");
                            }}
                            className="py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-red-600/20 transition-colors"
                          >
                            Exit
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                <Toaster />
                <Sonner />
                <ScrollToTopButton />
              </MemoryRouter>
            </WorkoutProvider>
          </ExerciseProvider>
        </SettingsProvider>
      </TooltipProvider>
    </QueryClientProvider>
  )
}
