"use client"

import React from "react"
import {
  Activity,
  Archive,
  BarChart3,
  Book,
  BookOpen,
  Box,
  Briefcase,
  Calendar as CalendarIcon,
  Car,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Database,
  Dumbbell,
  FileCheck2,
  FileText,
  Film,
  FlaskConical,
  Globe,
  Heart,
  HelpCircle,
  Home,
  Hospital,
  Image,
  Key,
  LayoutGrid,
  Mail,
  MessageSquare,
  Palette,
  PieChart,
  Pill,
  Plane,
  Settings,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Star,
  Stethoscope,
  StickyNote,
  Target,
  Trash,
  Users,
  Wand2,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react"
import { ALL_DASHBOARD_TILE_IDS } from "@/lib/dashboard-settings"
import { ALL_REGISTRY_MODULES } from "@/lib/module-registry"

export interface ModuleIconDef {
  icon: LucideIcon
  accent: string
  tintBg: string
}

const MODULE_ICON_REGISTRY: Record<string, ModuleIconDef> = {
  // Core & Dashboard tiles
  dashboard: { icon: Home, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  calendar: { icon: CalendarIcon, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  "secure-database": { icon: Database, accent: "text-indigo-400", tintBg: "bg-indigo-500/15 border-indigo-500/30" },
  "type-social-security": { icon: Shield, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  "type-app-dev-journal": { icon: BookOpen, accent: "text-violet-400", tintBg: "bg-violet-500/15 border-violet-500/30" },
  "type-ag-tracker": { icon: BarChart3, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  "type-gdft": { icon: Dumbbell, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  passwords: { icon: Key, accent: "text-purple-400", tintBg: "bg-purple-500/15 border-purple-500/30" },
  "security-audit": { icon: Shield, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  favorites: { icon: Star, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  trash: { icon: Trash, accent: "text-slate-400", tintBg: "bg-slate-500/15 border-slate-500/30" },
  "generate-password": { icon: Wand2, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "financial-cards": { icon: CreditCard, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "type-payment-cards": { icon: CreditCard, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "type-subscriptions": { icon: Zap, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-vehicles": { icon: Car, accent: "text-sky-400", tintBg: "bg-sky-500/15 border-sky-500/30" },
  "type-vehicle-docs": { icon: FileText, accent: "text-sky-400", tintBg: "bg-sky-500/15 border-sky-500/30" },
  "type-maintenance": { icon: Wrench, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-travel": { icon: Plane, accent: "text-indigo-400", tintBg: "bg-indigo-500/15 border-indigo-500/30" },
  "type-business": { icon: Briefcase, accent: "text-orange-400", tintBg: "bg-orange-500/15 border-orange-500/30" },
  "type-clients": { icon: Users, accent: "text-indigo-400", tintBg: "bg-indigo-500/15 border-indigo-500/30" },
  "type-digital-life": { icon: Globe, accent: "text-pink-400", tintBg: "bg-pink-500/15 border-pink-500/30" },
  "type-diary": { icon: Book, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  "type-social": { icon: Smartphone, accent: "text-violet-400", tintBg: "bg-violet-500/15 border-violet-500/30" },
  "type-social-audit": { icon: Shield, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  "type-goals": { icon: Target, accent: "text-teal-400", tintBg: "bg-teal-500/15 border-teal-500/30" },
  "type-habits": { icon: Activity, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "type-tasks": { icon: CheckCircle2, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  "type-media": { icon: Image, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  "type-sticky-notes": { icon: StickyNote, accent: "text-amber-300", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-secure-notes": { icon: FileText, accent: "text-purple-300", tintBg: "bg-purple-500/15 border-purple-500/30" },
  "type-budget": { icon: PieChart, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "type-bills": { icon: CreditCard, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-assets": { icon: Box, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  settings: { icon: Settings, accent: "text-slate-300", tintBg: "bg-slate-500/15 border-slate-500/30" },

  // Health Hub modules & sub-pages
  "type-health-records": { icon: Heart, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  "type-health-issues": { icon: Activity, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  "type-condition-explorer": { icon: Stethoscope, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  "type-medical-snapshot": { icon: ClipboardList, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  "type-visit-hub-notes": { icon: FileText, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-visit-hub-letters": { icon: Mail, accent: "text-sky-400", tintBg: "bg-sky-500/15 border-sky-500/30" },
  "type-visit-hub-referrals": { icon: Share2, accent: "text-indigo-400", tintBg: "bg-indigo-500/15 border-indigo-500/30" },
  "type-visit-hub-questions": { icon: HelpCircle, accent: "text-violet-400", tintBg: "bg-violet-500/15 border-violet-500/30" },
  "type-visit-hub-summary": { icon: FileCheck2, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "type-medications": { icon: Pill, accent: "text-purple-400", tintBg: "bg-purple-500/15 border-purple-500/30" },
  "type-pillbox": { icon: Pill, accent: "text-sky-400", tintBg: "bg-sky-500/15 border-sky-500/30" },
  pillbox: { icon: Pill, accent: "text-sky-400", tintBg: "bg-sky-500/15 border-sky-500/30" },
  "type-health-ai": { icon: Sparkles, accent: "text-amber-300", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-vitals": { icon: Heart, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  "type-lab-results": { icon: FlaskConical, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "type-health-diary": { icon: Book, accent: "text-teal-400", tintBg: "bg-teal-500/15 border-teal-500/30" },
  "type-energy-mood": { icon: Zap, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  "type-health-portals": { icon: Globe, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  "type-doctors": { icon: Users, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  "type-medical": { icon: Shield, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },

  // Health Hub internal tab & category IDs
  today: { icon: Home, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  checkin: { icon: Activity, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "my-health": { icon: Heart, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  issues: { icon: Activity, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  conditions: { icon: Stethoscope, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  records: { icon: FileText, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  vitals: { icon: Heart, accent: "text-rose-400", tintBg: "bg-rose-500/15 border-rose-500/30" },
  labs: { icon: FlaskConical, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  meds: { icon: Pill, accent: "text-purple-400", tintBg: "bg-purple-500/15 border-purple-500/30" },
  "care-team": { icon: Hospital, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  doctors: { icon: Users, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  appointments: { icon: CalendarIcon, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  correspondence: { icon: MessageSquare, accent: "text-indigo-400", tintBg: "bg-indigo-500/15 border-indigo-500/30" },
  referrals: { icon: Share2, accent: "text-indigo-400", tintBg: "bg-indigo-500/15 border-indigo-500/30" },
  letters: { icon: Mail, accent: "text-sky-400", tintBg: "bg-sky-500/15 border-sky-500/30" },
  "visit-records": { icon: ClipboardList, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  notes: { icon: FileText, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  questions: { icon: HelpCircle, accent: "text-violet-400", tintBg: "bg-violet-500/15 border-violet-500/30" },
  summary: { icon: FileCheck2, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  snapshot: { icon: ClipboardList, accent: "text-blue-400", tintBg: "bg-blue-500/15 border-blue-500/30" },
  tools: { icon: Wrench, accent: "text-purple-400", tintBg: "bg-purple-500/15 border-purple-500/30" },
  ai: { icon: Sparkles, accent: "text-amber-300", tintBg: "bg-amber-500/15 border-amber-500/30" },
  archived: { icon: Archive, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  contacts: { icon: Users, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  todo: { icon: CheckCircle2, accent: "text-emerald-400", tintBg: "bg-emerald-500/15 border-emerald-500/30" },
  "home-automation": { icon: Home, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
  memories: { icon: Film, accent: "text-cyan-400", tintBg: "bg-cyan-500/15 border-cyan-500/30" },
  paintings: { icon: Palette, accent: "text-amber-400", tintBg: "bg-amber-500/15 border-amber-500/30" },
}

const FALLBACK_ICON_DEF: ModuleIconDef = {
  icon: LayoutGrid,
  accent: "text-slate-300",
  tintBg: "bg-white/10 border-white/15",
}

// Dev-time invariant: fail loudly if any registry module or dashboard tile has no icon entry
if (process.env.NODE_ENV !== "production") {
  const missing: string[] = []
  for (const mod of ALL_REGISTRY_MODULES) {
    if (!MODULE_ICON_REGISTRY[mod.id]) missing.push(mod.id)
  }
  for (const tileId of ALL_DASHBOARD_TILE_IDS) {
    if (!MODULE_ICON_REGISTRY[tileId]) missing.push(tileId)
  }
  if (missing.length > 0) {
    console.warn(`[ModuleIcon] Missing icon registry entry for module(s): ${missing.join(", ")}`)
  }
}

export function getModuleIconDef(id: string): ModuleIconDef {
  return MODULE_ICON_REGISTRY[id] || FALLBACK_ICON_DEF
}

export interface ModuleIconProps {
  id: string
  size?: number
  dimmed?: boolean
  badge?: boolean
  className?: string
}

export function ModuleIcon({
  id,
  size = 18,
  dimmed = false,
  badge = true,
  className = "",
}: ModuleIconProps) {
  const def = getModuleIconDef(id)
  const Icon = def.icon

  if (!badge) {
    return (
      <Icon
        size={size}
        className={`shrink-0 ${def.accent} ${dimmed ? "opacity-40 grayscale" : ""} ${className}`}
        aria-hidden="true"
      />
    )
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg border shrink-0 p-1.5 ${def.tintBg} ${def.accent} ${
        dimmed ? "opacity-40 grayscale" : ""
      } ${className}`}
      aria-hidden="true"
    >
      <Icon size={size} />
    </span>
  )
}
