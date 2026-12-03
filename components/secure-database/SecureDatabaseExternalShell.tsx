"use client"

import React, { useState } from "react"
import { Database } from "lucide-react"
import SecureDatabase from "./secure-database"
import { ExternalAppShell, type ExternalAppPageItem } from "@/components/shared/ExternalAppShell"
import { readExternalAppEntry } from "@/lib/external-app-settings"

const DB_PAGES: ExternalAppPageItem[] = [
  {
    id: "databases",
    label: "All Databases",
    groupId: "database",
    groupLabel: "Secure Database",
    tooltip: "Browse and manage your custom databases and tables",
    keywords: ["databases", "tables", "collections", "home"],
    lockedVisible: true,
  },
  {
    id: "records",
    label: "Records & Fields",
    groupId: "database",
    groupLabel: "Secure Database",
    tooltip: "View and edit database records",
    keywords: ["records", "rows", "fields", "schema"],
  },
]

interface SecureDatabaseExternalShellProps {
  setActivePage?: (page: string) => void
  onOpenHelp?: (targetId?: string) => void
}

export default function SecureDatabaseExternalShell({
  setActivePage,
  onOpenHelp,
}: SecureDatabaseExternalShellProps) {
  const [activePageId, setActivePageId] = useState("databases")
  const entry = readExternalAppEntry("secure-database")

  const navigateSlh = (url: string) => {
    if (setActivePage) {
      const target = url.includes("page=")
        ? new URL(url, "http://localhost").searchParams.get("page") || "dashboard"
        : "dashboard"
      setActivePage(target)
    }
  }

  return (
    <ExternalAppShell
      appId="secure-database"
      appTitle="Database"
      appIcon={<Database className="h-4 w-4 text-indigo-400" />}
      homePageId="databases"
      activePageId={activePageId}
      pages={DB_PAGES}
      onSelectPage={(id) => setActivePageId(id)}
      onBack={() => navigateSlh(entry.url)}
      onExit={(url) => navigateSlh(url)}
      onOpenHelp={onOpenHelp ? () => onOpenHelp("secure-database") : undefined}
      previousPageLabel={entry.label}
    >
      <div className="min-h-full">
        <SecureDatabase onOpenHelp={onOpenHelp} />
      </div>
    </ExternalAppShell>
  )
}
