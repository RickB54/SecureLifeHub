"use client"

import React, { Suspense } from "react"
import CentralCalendarPage from "@/components/central-calendar-page"
import { useVault } from "@/hooks/use-vault"

function CalendarRouteContent() {
  const { items } = useVault()
  return <CentralCalendarPage records={items || []} standalone={true} />
}

export default function CalendarRoutePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#121212] text-gray-400 p-8 text-sm">Loading Calendar...</div>}>
      <CalendarRouteContent />
    </Suspense>
  )
}
