"use client"

import React, { Suspense, useEffect } from "react"
import CentralCalendarPage from "@/components/central-calendar-page"
import { useVault } from "@/hooks/use-vault"
import { recordPageVisit } from "@/lib/recent-visits"

function CalendarRouteContent() {
  const { items } = useVault()
  useEffect(() => {
    recordPageVisit("calendar", "Calendar", "/calendar")
  }, [])
  return <CentralCalendarPage records={items || []} standalone={true} />
}

export default function CalendarRoutePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#121212] text-gray-400 p-8 text-sm">Loading Calendar...</div>}>
      <CalendarRouteContent />
    </Suspense>
  )
}
