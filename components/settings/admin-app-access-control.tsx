"use client"

import React, { useState, useEffect } from "react"
import { Shield, RefreshCw, Loader2, Lock, Eye, CheckCircle2, AlertTriangle, Users } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import {
  SLH_CONTROLLED_APPS,
  loadAdminUsersAndPermissions,
  setUserAppPermission,
  type AdminAccessOverview,
  type AppAccessLevel,
} from "@/lib/app-access-control"

export function AdminAppAccessControl({ isOpen }: { isOpen: boolean }) {
  const { user, isAdmin } = useAuth()
  const [loading, setLoading] = useState(false)
  const [overview, setOverview] = useState<AdminAccessOverview | null>(null)
  const [selectedUserId, setSelectedUserId] = useState<string>("")
  const [savingKey, setSavingKey] = useState<string | null>(null)

  const fetchOverview = async (force = false) => {
    if (!isAdmin) return
    setLoading(true)
    const res = await loadAdminUsersAndPermissions(force, 50)
    setOverview(res)
    if (!selectedUserId && res.users.length > 0) {
      const firstNonAdmin = res.users.find((u) => u.role !== "admin") || res.users[0]
      setSelectedUserId(firstNonAdmin.id)
    }
    setLoading(false)
  }

  // Lazy load ONLY when the Admin opens this section (egress-minimal, cached per session)
  useEffect(() => {
    if (isOpen && isAdmin && !overview) {
      fetchOverview(false)
    }
  }, [isOpen, isAdmin])

  if (!isAdmin) return null

  const selectedUser = overview?.users.find((u) => u.id === selectedUserId) || null
  const currentPerms = (selectedUser && overview?.permissionsByUser[selectedUser.id]) || {}

  const handleSetLevel = async (appId: string, level: AppAccessLevel) => {
    if (!user?.id || !selectedUser) return
    const key = `${selectedUser.id}:${appId}`
    setSavingKey(key)
    try {
      await setUserAppPermission(selectedUser.id, appId, level, user.id)
      setOverview((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          permissionsByUser: {
            ...prev.permissionsByUser,
            [selectedUser.id]: {
              ...(prev.permissionsByUser[selectedUser.id] || {}),
              [appId]: level,
            },
          },
        }
      })
      toast.success(`Updated access for ${selectedUser.email}`)
    } catch (err: any) {
      toast.error(err?.message || "Failed to update permission")
    } finally {
      setSavingKey(null)
    }
  }

  const handleBulkAll = async (level: AppAccessLevel) => {
    if (!user?.id || !selectedUser || selectedUser.role === "admin") return
    setSavingKey(`bulk:${selectedUser.id}`)
    try {
      for (const app of SLH_CONTROLLED_APPS) {
        await setUserAppPermission(selectedUser.id, app.id, level, user.id)
      }
      setOverview((prev) => {
        if (!prev) return prev
        const nextMap: Record<string, AppAccessLevel> = {}
        SLH_CONTROLLED_APPS.forEach((a) => {
          nextMap[a.id] = level
        })
        return {
          ...prev,
          permissionsByUser: {
            ...prev.permissionsByUser,
            [selectedUser.id]: nextMap,
          },
        }
      })
      toast.success(level === "none" ? `Revoked all apps for ${selectedUser.email}` : `Granted all apps (${level}) for ${selectedUser.email}`)
    } catch (err: any) {
      toast.error(err?.message || "Bulk update failed")
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            <strong>Admin-Only Control:</strong> New users default to <strong>No access</strong> until granted here. Other users&apos; Password Vault contents remain strictly private even from admin.
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => fetchOverview(true)}
          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {loading && !overview ? (
        <div className="py-8 flex items-center justify-center gap-2 text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading users &amp; app permissions...
        </div>
      ) : overview?.error ? (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Could not load App Access Control</div>
            <div className="text-[11px] opacity-90 mt-0.5">{overview.error}</div>
            {!overview.tablesReady && (
              <div className="text-[11px] text-amber-200 mt-1">
                Run the SQL migration <code>20261209_user_isolation_admin_and_app_access.sql</code> in Supabase SQL Editor, then click Refresh.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Users List */}
          <div className="rounded-xl bg-black/30 border border-white/10 p-3 space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-gray-400 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-blue-400" /> Users ({overview?.users.length || 0})
            </div>
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
              {(overview?.users || []).map((u) => {
                const active = u.id === selectedUserId
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUserId(u.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? "bg-blue-600/20 border-blue-500/50 text-white"
                        : "bg-white/[0.03] border-white/5 hover:border-white/15 text-gray-300"
                    }`}
                  >
                    <div className="font-bold truncate">{u.email}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${
                          u.role === "admin"
                            ? "bg-amber-500/25 text-amber-300 border border-amber-500/35"
                            : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {u.role}
                      </span>
                      {u.id === user?.id && <span className="text-[10px] text-blue-300">(You)</span>}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Per-App Permissions Grid */}
          <div className="md:col-span-2 rounded-xl bg-black/30 border border-white/10 p-3 space-y-3">
            {!selectedUser ? (
              <div className="py-8 text-center text-gray-500">Select a user to manage app permissions.</div>
            ) : selectedUser.role === "admin" ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-1">
                <div className="font-black text-sm">{selectedUser.email} — Admin</div>
                <p className="text-[11px] opacity-90">
                  Admin automatically has Full Control over every app in SLH. Admin access cannot be downgraded by anyone else.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <div>
                    <div className="font-black text-white">{selectedUser.email}</div>
                    <div className="text-[11px] text-gray-400">Default is No access until granted below.</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingKey === `bulk:${selectedUser.id}`}
                      onClick={() => handleBulkAll("full")}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 font-bold text-[11px] cursor-pointer"
                    >
                      Grant all (Full)
                    </button>
                    <button
                      type="button"
                      disabled={savingKey === `bulk:${selectedUser.id}`}
                      onClick={() => handleBulkAll("none")}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold text-[11px] cursor-pointer"
                    >
                      Revoke all
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                  {SLH_CONTROLLED_APPS.map((app) => {
                    const level: AppAccessLevel = currentPerms[app.id] || "none"
                    const busy = savingKey === `${selectedUser.id}:${app.id}`
                    return (
                      <div
                        key={app.id}
                        className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{app.label}</div>
                          <div className="text-[10px] text-gray-500">{app.category}</div>
                        </div>
                        <div className="inline-flex items-center rounded-lg bg-black/50 border border-white/10 p-0.5 gap-0.5">
                          {(
                            [
                              { id: "none", label: "No access", icon: Lock, activeCls: "bg-rose-600 text-white" },
                              { id: "view", label: "View only", icon: Eye, activeCls: "bg-amber-600 text-white" },
                              { id: "full", label: "Full control", icon: CheckCircle2, activeCls: "bg-emerald-600 text-white" },
                            ] as const
                          ).map((opt) => {
                            const Icon = opt.icon
                            const isActive = level === opt.id
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetLevel(app.id, opt.id)}
                                className={`px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                  isActive ? opt.activeCls : "text-gray-400 hover:text-white"
                                }`}
                              >
                                <Icon className="h-3 w-3" /> {opt.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
