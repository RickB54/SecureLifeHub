import { Activity, Calendar, ChevronsDown, ChevronsUp, Home, Key, Wand2, CreditCard, User, Settings, ChevronDown, ChevronRight, FileText, Film, Shield, Star, Car, Wrench, Briefcase, Users, Box, Globe, Smartphone, Book, Plane, Target, Image, Trash, Pill, Palette, PieChart as PieChartIcon, Sparkles, Database, Zap, CheckCircle2, StickyNote, BookOpen, Hospital, Mail, Share2, HelpCircle, FileCheck2, FlaskConical, BarChart3, ClipboardList, Stethoscope } from "lucide-react"
import { HEALTH_LABELS } from "./health-labels"

export const sidebarSections = [
    {
        id: "dashboard",
        title: "Dashboard",
        color: "blue",
        items: [{ id: "dashboard", label: "Dashboard", icon: <Home className="h-5 w-5" /> }],
        isTopLevel: true,
    },
    {
        id: "calendar",
        title: "Calendar",
        color: "cyan",
        items: [{ id: "calendar", label: "Calendar", icon: <Calendar className="h-5 w-5" /> }],
        isTopLevel: true,
    },
    {
        id: "secure-database",
        title: "Secure Database",
        color: "indigo",
        items: [{ id: "secure-database", label: "Secure Database", icon: <Database className="h-5 w-5" /> }],
        isTopLevel: true,
    },
    {
        id: "social-security",
        title: "Social Security",
        color: "blue",
        items: [{ id: "type-social-security", label: "Social Security", icon: <Shield className="h-5 w-5" /> }],
        isTopLevel: true,
    },
    {
        id: "app-dev-journal",
        title: "App Dev Journal",
        color: "violet",
        items: [
            { id: "type-app-dev-journal", label: "App Dev Journal", icon: <BookOpen className="h-5 w-5" /> },
            { id: "type-ag-tracker", label: "AG Account Tracker", icon: <BarChart3 className="h-4 w-4" /> },
        ],
    },
    {
        id: "vault",
        title: "Vault",
        color: "orange",
        items: [
            { id: "passwords", label: "Passwords", icon: <Key className="h-5 w-5" /> },
            { id: "security-audit", label: "Security Audit", icon: <Shield className="h-5 w-5" /> },
            { id: "favorites", label: "Favorites", icon: <Star className="h-5 w-5" /> },
            { id: "trash", label: "Deleted", icon: <Trash className="h-5 w-5" /> },
            { id: "generate-password", label: "Generate Password", icon: <Wand2 className="h-5 w-5" /> },
        ],
    },
    {
        id: "healthFitness",
        title: "Health & Fitness",
        color: "rose",
        items: [
            { id: "type-health-records", label: "Health Hub", icon: <Hospital className="h-4 w-4" /> },
            { id: "type-health-issues", label: HEALTH_LABELS.HEALTH_ISSUES, icon: <Activity className="h-4 w-4" /> },
            { id: "type-condition-explorer", label: HEALTH_LABELS.CONDITION_EXPLORER, icon: <Stethoscope className="h-4 w-4" /> },
            { id: "type-medical-snapshot", label: "Medical Snapshot", icon: <ClipboardList className="h-4 w-4" /> },
            { id: "type-visit-hub-notes", label: HEALTH_LABELS.MY_NOTES, icon: <FileText className="h-4 w-4" /> },
            { id: "type-visit-hub-letters", label: HEALTH_LABELS.LETTERS_FROM_DOCTORS, icon: <Mail className="h-4 w-4" /> },
            { id: "type-visit-hub-referrals", label: "Referrals", icon: <Share2 className="h-4 w-4" /> },
            { id: "type-visit-hub-questions", label: "Questions", icon: <HelpCircle className="h-4 w-4" /> },
            { id: "type-visit-hub-summary", label: "Visit Summary", icon: <FileCheck2 className="h-4 w-4" /> },
            { id: "type-medications", label: "Medications", icon: <Pill className="h-4 w-4" /> },
            { id: "type-pillbox", label: HEALTH_LABELS.PILL_BOX, icon: <Pill className="h-4 w-4" /> },
            { id: "type-health-ai", label: "Dr. AI", icon: <Sparkles className="h-4 w-4" /> },
            { id: "type-vitals", label: "Vitals", icon: <FileText className="h-4 w-4" /> },
            { id: "type-lab-results", label: "Lab Results", icon: <FlaskConical className="h-4 w-4" /> },
            { id: "type-health-diary", label: "Health Diary", icon: <FileText className="h-4 w-4" /> },
            { id: "type-energy-mood", label: "Energy & Mood", icon: <Zap className="h-4 w-4" /> },
            { id: "type-health-portals", label: "Health Portals", icon: <Globe className="h-4 w-4" /> },
            { id: "type-doctors", label: "My Doctors", icon: <Users className="h-4 w-4" /> },
            { id: "type-medical", label: "Health Insurance", icon: <FileText className="h-4 w-4" /> },
            { id: "type-gdft", label: "Gym Day\nFit Tracker", icon: <Activity className="h-4 w-4" /> },
        ]
    },
    {
        id: "vehicles",
        title: "Auto",
        color: "sky",
        items: [
            { id: "type-vehicles", label: "Vehicles", icon: <Car className="h-4 w-4" /> },
            { id: "type-vehicle-docs", label: "Registration & Docs", icon: <FileText className="h-4 w-4" /> },
            { id: "type-maintenance", label: "Maintenance Logs", icon: <Wrench className="h-4 w-4" /> },
        ]
    },
    {
        id: "travel",
        title: "Travel",
        color: "indigo",
        items: [
            { id: "type-travel", label: "Travel Hub", icon: <Plane className="h-4 w-4" /> },
        ]
    },
    {
        id: "business",
        title: "Business & Projects",
        color: "indigo",
        items: [
            { id: "type-business", label: "Business Hub", icon: <Briefcase className="h-4 w-4" /> },
            { id: "type-clients", label: "Client Records", icon: <Users className="h-4 w-4" /> },
        ]
    },
    {
        id: "assets",
        title: "Assets & Inventory",
        color: "cyan",
        items: [
            { id: "type-payment-cards", label: "Payment Cards", icon: <CreditCard className="h-4 w-4" /> },
            { id: "type-assets", label: "Asset Ledger", icon: <Box className="h-4 w-4" /> },
            { id: "type-bills", label: "Smart Bill Tracker", icon: <CreditCard className="h-4 w-4" /> },
            { id: "type-budget", label: "Budget Manager", icon: <PieChartIcon className="h-4 w-4" /> },
        ]
    },
    {
        id: "media",
        title: "Memories & Media",
        color: "pink",
        items: [
            { id: "type-media", label: "Secure Pictures & Videos", icon: <Image className="h-4 w-4" /> },
            { id: "memories", label: "Memories", icon: <Film className="h-4 w-4" /> },
            { id: "paintings", label: "Paintings", icon: <Palette className="h-4 w-4" /> },
        ]
    },
    {
        id: "goals",
        title: "Goals & Planning",
        color: "teal",
        items: [
            { id: "type-goals", label: "Goals & Timeline", icon: <Target className="h-4 w-4" /> },
            { id: "type-habits", label: "Habit Stack Builder", icon: <Activity className="h-4 w-4" /> },
            { id: "type-tasks", label: "Task Architect", icon: <CheckCircle2 className="h-4 w-4" /> },
        ]
    },
    {
        id: "digitalLife",
        title: "Social Life",
        color: "violet",
        items: [
            { id: "type-secure-notes", label: "Secure Notes", icon: <FileText className="h-4 w-4" /> },
            { id: "type-sticky-notes", label: "Sticky Notes", icon: <StickyNote className="h-4 w-4" /> },
            { id: "type-digital-life", label: "Online Presence", icon: <Globe className="h-4 w-4" /> },
            { id: "type-diary", label: "My Diary", icon: <Book className="h-4 w-4" /> },
            { id: "type-subscriptions", label: "Subscription Manager", icon: <CreditCard className="h-4 w-4" /> },
            { id: "type-social", label: "Social Media", icon: <Smartphone className="h-4 w-4" /> },
            { id: "type-social-audit", label: "Social Media Security Audit", icon: <Shield className="h-4 w-4" /> },
        ]
    },
    {
        id: "settings",
        title: "Settings",
        color: "gray",
        items: [{ id: "settings", label: "Settings", icon: <Settings className="h-5 w-5" /> }],
        isTopLevel: true,
    },
]
