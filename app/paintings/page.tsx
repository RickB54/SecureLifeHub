"use client"

import React, { useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { ShowcaseGalleryPage } from "@/components/showcase/ShowcaseGalleryPage"
import { AppDisabledScreen } from "@/components/dashboard/AppDisabledScreen"
import { SlhMenuDrawer } from "@/components/slh-menu-drawer"
import { isAdminPanelEmail } from "@/lib/admin-activity-tracker"
import { useUserAppAccess } from "@/lib/user-app-access"

export default function PaintingsRoutePage() {
  const { user, loading, getAppAccess } = useAuth()
  const router = useRouter()
  const isAdmin = isAdminPanelEmail(user?.email)
  const { isEnabled, loaded } = useUserAppAccess(user?.id, isAdmin)
  const [menuOpen, setMenuOpen] = useState(false)

  if (loading || (!isAdmin && !loaded)) {
    return <div className="min-h-screen bg-[#0a0d14] text-slate-400 flex items-center justify-center text-sm">Loading...</div>
  }

  const accessLevel = isAdmin ? "full" : getAppAccess("paintings")
  const allowed = isAdmin || (accessLevel !== "none" && isEnabled("paintings"))

  if (!allowed) {
    return <AppDisabledScreen appName="Paintings" onBack={() => router.push("/?page=dashboard")} />
  }

  return (
    <>
      <ShowcaseGalleryPage
        page="paintings"
        readOnly={!isAdmin && accessLevel !== "full"}
        onBack={() => router.push("/?page=dashboard")}
      />
      <SlhMenuDrawer
        open={menuOpen}
        onOpen={() => setMenuOpen(true)}
        showEdgeHandle={Boolean(user)}
        onClose={() => setMenuOpen(false)}
        activePage="paintings"
        lockedModules={new Set()}
        onNavigateHref={(href) => router.push(href)}
        onOpenHelp={() => {}}
      />
    </>
  )
}
