"use client"

import React, { useState, useEffect, useMemo } from "react"
import {
  Shield,
  RefreshCw,
  Loader2,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Users,
  UserPlus,
  KeyRound,
  Copy,
  Check,
  Trash2,
  Ban,
  UserCheck,
  Wand2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import {
  DASHBOARD_CORE_APPS,
  DASHBOARD_QUICK_TOOLS,
  type DashboardAppConfigItem,
} from "@/lib/dashboard-settings"
import {
  SLH_CONTROLLED_APPS,
  DEFAULT_ALLOWED_APP_IDS,
  getDefaultAppAccess,
  loadAdminUsersAndPermissions,
  setUserAppPermission,
  adminCreateUser,
  adminResetUserPassword,
  adminToggleUserDisabled,
  adminDeleteUser,
  type AdminAccessOverview,
  type AppAccessLevel,
} from "@/lib/app-access-control"
import { getUserAppAccess } from "@/lib/user-app-access"
import { UserAppAccessChip } from "@/components/dashboard/UserAppAccessChip"

function generateStrongTempPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const lower = "abcdefghijkmnopqrstuvwxyz"
  const digits = "23456789"
  const symbols = "!@#$%&*-_+"
  const all = upper + lower + digits + symbols
  const pick = (pool: string) => {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    return pool[arr[0] % pool.length]
  }
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)]
  for (let i = chars.length; i < length; i++) {
    chars.push(pick(all))
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    const j = arr[0] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join("")
}

export function AdminAppAccessControl({ isOpen }: { isOpen: boolean }) {
  const { user, isAdmin } = useAuth()
  const [loading, setLoading] = useState(false)
  const [overview, setOverview] = useState<AdminAccessOverview | null>(null)
  const [selectedUserId, setSelectedUserId] = useState<string>("")
  const [savingKey, setSavingKey] = useState<string | null>(null)

  // Add User state
  const [showAddUser, setShowAddUser] = useState(false)
  const [newEmail, setNewEmail] = useState("")
  const [newTempPassword, setNewTempPassword] = useState("")
  const [showNewPass, setShowNewPass] = useState(false)
  const [creatingUser, setCreatingUser] = useState(false)

  // One-time temporary password display (never stored, never logged, cleared on dismiss)
  const [oneTimeSecret, setOneTimeSecret] = useState<{
    email: string
    password: string
    context: "created" | "reset"
  } | null>(null)
  const [copiedSecret, setCopiedSecret] = useState(false)

  // Reset Password inline panel
  const [showResetBox, setShowResetBox] = useState(false)
  const [resetTempPassword, setResetTempPassword] = useState("")
  const [showResetPass, setShowResetPass] = useState(false)
  const [resettingPass, setResettingPass] = useState(false)

  // Delete User inline confirmation panel
  const [showDeleteBox, setShowDeleteBox] = useState(false)
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState("")
  const [deletingUser, setDeletingUser] = useState(false)
  const [lastDeleteSummary, setLastDeleteSummary] = useState<{
    email: string
    counts: Record<string, number>
  } | null>(null)

  // Disable/enable busy flag
  const [togglingDisable, setTogglingDisable] = useState(false)

  const coreApps = DASHBOARD_CORE_APPS
  const quickTools = DASHBOARD_QUICK_TOOLS
  const integrationApps = useMemo(
    () => SLH_CONTROLLED_APPS.filter((a) => a.group === "Integrations"),
    []
  )
  const defaultAllowedVisibleCount = useMemo(
    () => [...coreApps, ...quickTools].filter((a) => DEFAULT_ALLOWED_APP_IDS.has(a.id)).length,
    [coreApps, quickTools]
  )

  const fetchOverview = async (force = false, selectId?: string) => {
    if (!isAdmin) return
    setLoading(true)
    const res = await loadAdminUsersAndPermissions(force, 50)
    setOverview(res)
    if (selectId) {
      setSelectedUserId(selectId)
    } else if (
      (!selectedUserId || !res.users.some((u) => u.id === selectedUserId)) &&
      res.users.length > 0
    ) {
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

  // Close per-user action drawers when switching selected user
  useEffect(() => {
    setShowResetBox(false)
    setResetTempPassword("")
    setShowDeleteBox(false)
    setDeleteConfirmEmail("")
  }, [selectedUserId])

  if (!isAdmin) return null

  const selectedUser = overview?.users.find((u) => u.id === selectedUserId) || null
  const currentPerms = (selectedUser && overview?.permissionsByUser[selectedUser.id]) || {}
  const adminApiReady = Boolean(overview?.adminApiAvailable)

  const handleSetLevel = async (appId: string, level: AppAccessLevel, mergedChildren: string[] = []) => {
    if (!user?.id || !selectedUser) return
    const key = `${selectedUser.id}:${appId}`
    setSavingKey(key)
    try {
      const targetIds = [appId, ...mergedChildren]
      for (const tid of targetIds) {
        await setUserAppPermission(selectedUser.id, tid, level, user.id)
      }
      setOverview((prev) => {
        if (!prev) return prev
        const nextUserPerms = { ...(prev.permissionsByUser[selectedUser.id] || {}) }
        for (const tid of targetIds) nextUserPerms[tid] = level
        return {
          ...prev,
          permissionsByUser: {
            ...prev.permissionsByUser,
            [selectedUser.id]: nextUserPerms,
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
      toast.success(
        level === "none"
          ? `Revoked all apps for ${selectedUser.email}`
          : `Granted all apps (${level}) for ${selectedUser.email}`
      )
    } catch (err: any) {
      toast.error(err?.message || "Bulk update failed")
    } finally {
      setSavingKey(null)
    }
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanEmail = newEmail.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.error("Enter a valid email address.")
      return
    }
    if (newTempPassword.length < 8) {
      toast.error("Temporary password must be at least 8 characters.")
      return
    }
    setCreatingUser(true)
    try {
      const tempPassCopy = newTempPassword
      const created = await adminCreateUser(cleanEmail, tempPassCopy)
      setOneTimeSecret({ email: created.email, password: tempPassCopy, context: "created" })
      setCopiedSecret(false)
      setNewEmail("")
      setNewTempPassword("")
      setShowAddUser(false)
      toast.success(`Created ${created.email}. Share their temporary password once.`)
      await fetchOverview(true, created.id)
    } catch (err: any) {
      toast.error(err?.message || "Could not create user.")
    } finally {
      setCreatingUser(false)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedUser || selectedUser.role === "admin") return
    if (resetTempPassword.length < 8) {
      toast.error("Temporary password must be at least 8 characters.")
      return
    }
    setResettingPass(true)
    try {
      const tempPassCopy = resetTempPassword
      await adminResetUserPassword(selectedUser.id, tempPassCopy)
      setOneTimeSecret({ email: selectedUser.email, password: tempPassCopy, context: "reset" })
      setCopiedSecret(false)
      setResetTempPassword("")
      setShowResetBox(false)
      toast.success(`Reset password for ${selectedUser.email}. They must change it on next sign-in.`)
      await fetchOverview(true, selectedUser.id)
    } catch (err: any) {
      toast.error(err?.message || "Could not reset password.")
    } finally {
      setResettingPass(false)
    }
  }

  const handleToggleDisable = async () => {
    if (!selectedUser || selectedUser.role === "admin") return
    setTogglingDisable(true)
    try {
      const nextDisable = !selectedUser.disabled
      await adminToggleUserDisabled(selectedUser.id, nextDisable)
      toast.success(
        nextDisable
          ? `Disabled sign-in for ${selectedUser.email} (data preserved).`
          : `Re-enabled sign-in for ${selectedUser.email}.`
      )
      await fetchOverview(true, selectedUser.id)
    } catch (err: any) {
      toast.error(err?.message || "Could not update user status.")
    } finally {
      setTogglingDisable(false)
    }
  }

  const handleDeleteUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedUser || selectedUser.role === "admin") return
    if (deleteConfirmEmail.trim().toLowerCase() !== selectedUser.email.toLowerCase()) {
      toast.error("Typed email does not match the selected user.")
      return
    }
    setDeletingUser(true)
    try {
      const res = await adminDeleteUser(selectedUser.id, deleteConfirmEmail.trim())
      setLastDeleteSummary({ email: res.deletedEmail, counts: res.deletedCounts })
      setShowDeleteBox(false)
      setDeleteConfirmEmail("")
      toast.success(`Permanently deleted ${res.deletedEmail} and all of their data.`)
      await fetchOverview(true)
    } catch (err: any) {
      toast.error(err?.message || "Could not delete user.")
    } finally {
      setDeletingUser(false)
    }
  }

  const handleCopyOneTimeSecret = async () => {
    if (!oneTimeSecret) return
    try {
      await navigator.clipboard.writeText(oneTimeSecret.password)
      setCopiedSecret(true)
      toast.success("Temporary password copied to clipboard.")
    } catch {
      toast.error("Could not copy to clipboard.")
    }
  }

  const renderAppRow = (
    app:
      | DashboardAppConfigItem
      | { id: string; label: string; mergedChildren?: string[]; mergedChildrenLabels?: string[] }
  ) => {
    if (!selectedUser) return null
    const children = app.mergedChildren || []
    const childLabels = app.mergedChildrenLabels || []
    const legacyChildOverrideId = children.find((cid) => cid in currentPerms)
    const hasOverride = app.id in currentPerms || Boolean(legacyChildOverrideId)
    const effectiveLevel: AppAccessLevel =
      app.id in currentPerms
        ? currentPerms[app.id]
        : legacyChildOverrideId
          ? currentPerms[legacyChildOverrideId]
          : getDefaultAppAccess(app.id)
    const defaultLevel = getDefaultAppAccess(app.id)
    const busy = savingKey === `${selectedUser.id}:${app.id}`
    return (
      <div
        key={app.id}
        className="p-2.5 rounded-xl border bg-white/[0.03] border-white/5 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-white truncate">{app.label}</span>
            {childLabels.length > 0 && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-white/10">
                Includes: {childLabels.join(", ")}
              </span>
            )}
            {hasOverride ? (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-bold uppercase">
                Override
              </span>
            ) : (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-gray-400 border border-white/10 font-medium">
                Default: {defaultLevel === "full" ? "Full" : "No access"}
              </span>
            )}
          </div>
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
            const isActive = effectiveLevel === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => handleSetLevel(app.id, opt.id, children)}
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
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Top Info Banner */}
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2 max-w-2xl">
          <Shield className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            <strong>Admin-Only Control:</strong> {defaultAllowedVisibleCount} of {coreApps.length + quickTools.length} Dashboard apps are{" "}
            <strong>Full control</strong> by default for each user&apos;s own private data (including merged sub-apps).{" "}
            <strong>Media, Social Security &amp; Medicare, App Dev Journal, AG Account Tracker</strong>{" "}
            (and future apps) default to <strong>No access</strong>. Any setting below overrides the
            default. Users flagged <em>Must change password</em> are blocked from all apps until they
            set a new password. Other users&apos; Password Vault contents remain private even from admin.
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!adminApiReady}
            onClick={() => {
              setShowAddUser((v) => !v)
              if (!newTempPassword) setNewTempPassword(generateStrongTempPassword())
            }}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" /> Add User
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchOverview(true)}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Notice if SUPABASE_SERVICE_ROLE_KEY is not yet configured */}
      {overview && !overview.error && !overview.adminApiAvailable && (
        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
          <div className="text-[11px]">
            <strong>Server Admin Key Needed for User Management:</strong> Per-app permissions work now,
            but <strong>Add User, Reset Password, Disable, and Delete User</strong> require{" "}
            <code className="px-1 py-0.5 rounded bg-black/40 text-blue-100">SUPABASE_SERVICE_ROLE_KEY</code>{" "}
            in <code className="px-1 py-0.5 rounded bg-black/40 text-blue-100">.env.local</code> (and your
            hosting environment). Restart the server after adding it.
          </div>
        </div>
      )}

      {/* One-time temporary password display */}
      {oneTimeSecret && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-100 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-black text-emerald-300">
              <KeyRound className="h-4 w-4 shrink-0" />
              {oneTimeSecret.context === "created"
                ? `Temporary Password for ${oneTimeSecret.email} (Shown Once)`
                : `New Temporary Password for ${oneTimeSecret.email} (Shown Once)`}
            </div>
            <button
              type="button"
              onClick={() => setOneTimeSecret(null)}
              className="text-emerald-300/80 hover:text-white cursor-pointer"
              title="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[11px] text-emerald-200/90">
            Copy and share this temporary password privately. No email was sent. Once dismissed, it
            will never be shown again. They will be forced to create a new password on sign-in.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="px-3 py-1.5 rounded-lg bg-black/50 border border-emerald-500/30 font-mono text-sm text-white select-all">
              {oneTimeSecret.password}
            </code>
            <button
              type="button"
              onClick={handleCopyOneTimeSecret}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedSecret ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSecret ? "Copied" : "Copy Password"}
            </button>
            <button
              type="button"
              onClick={() => setOneTimeSecret(null)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-emerald-100 font-semibold cursor-pointer"
            >
              I&apos;ve saved it — Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Last deletion summary */}
      {lastDeleteSummary && (
        <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-gray-200 flex items-start justify-between gap-2">
          <div className="text-[11px]">
            <div className="font-bold text-white">
              Deleted account: {lastDeleteSummary.email}
            </div>
            <div className="text-gray-400 mt-0.5">
              {Object.keys(lastDeleteSummary.counts).length === 0
                ? "No user rows were present in any SLH table."
                : "Removed rows: " +
                  Object.entries(lastDeleteSummary.counts)
                    .map(([tbl, cnt]) => `${tbl} (${cnt})`)
                    .join(", ")}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastDeleteSummary(null)}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Add User Form */}
      {showAddUser && adminApiReady && (
        <form
          onSubmit={handleCreateUser}
          className="p-4 rounded-xl bg-black/40 border border-emerald-500/30 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="font-black text-white flex items-center gap-1.5">
              <UserPlus className="h-4 w-4 text-emerald-400" /> Add New User Account
            </div>
            <button
              type="button"
              onClick={() => setShowAddUser(false)}
              className="text-gray-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[11px] text-gray-400">
            Creates an immediately active account (no confirmation email sent). The user will be
            forced to create their own password on first sign-in.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-gray-300 mb-1">Email address</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="user@example.com"
                className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-300 mb-1">
                Temporary password (min 8 characters)
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    type={showNewPass ? "text" : "password"}
                    required
                    minLength={8}
                    value={newTempPassword}
                    onChange={(e) => setNewTempPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3 py-2 pr-9 rounded-lg bg-black/50 border border-white/15 text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                    title={showNewPass ? "Hide password" : "Show password"}
                  >
                    {showNewPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewTempPassword(generateStrongTempPassword())
                    setShowNewPass(true)
                  }}
                  className="px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Generate strong password"
                >
                  <Wand2 className="h-3.5 w-3.5 text-emerald-400" /> Generate
                </button>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddUser(false)}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingUser}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {creatingUser ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
              Create User
            </button>
          </div>
        </form>
      )}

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
                Run the SQL migration <code>20261209_user_isolation_admin_and_app_access.sql</code>{" "}
                in Supabase SQL Editor, then click Refresh.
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
            <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
              {(overview?.users || []).map((u) => {
                const active = u.id === selectedUserId
                return (
                  <div
                    key={u.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedUserId(u.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        setSelectedUserId(u.id)
                      }
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? "bg-blue-600/20 border-blue-500/50 text-white"
                        : "bg-white/[0.03] border-white/5 hover:border-white/15 text-gray-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold truncate">{u.email}</span>
                      <UserAppAccessChip
                        summary={getUserAppAccess(u.id, {
                          isAdmin: u.role === "admin",
                          overrides: overview?.permissionsByUser?.[u.id] || {},
                        })}
                        label={`Allowed apps for ${u.email}`}
                      />
                    </div>
                    <div className="mt-1 flex items-center gap-1 flex-wrap">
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
                      {u.mustChangePassword && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                          Must change password
                        </span>
                      )}
                      {u.disabled && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold">
                          Disabled
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Per-App Permissions & Account Actions */}
          <div className="md:col-span-2 rounded-xl bg-black/30 border border-white/10 p-3 space-y-3">
            {!selectedUser ? (
              <div className="py-8 text-center text-gray-500">
                Select a user to manage account status and app permissions.
              </div>
            ) : selectedUser.role === "admin" ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-1">
                <div className="font-black text-sm">{selectedUser.email} — Admin</div>
                <p className="text-[11px] opacity-90">
                  Admin automatically has Full Control over all {SLH_CONTROLLED_APPS.length} SLH apps.
                  Admin accounts cannot be deleted, disabled, or downgraded here.
                </p>
              </div>
            ) : (
              <>
                {/* Selected User Header & Admin Account Actions */}
                <div className="space-y-2.5 border-b border-white/10 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-black text-white flex items-center gap-1.5 flex-wrap">
                        <span>{selectedUser.email}</span>
                        {selectedUser.mustChangePassword && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                            Must change password (all apps blocked)
                          </span>
                        )}
                        {selectedUser.disabled && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold">
                            Disabled
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {DEFAULT_ALLOWED_APP_IDS.size} apps allowed by default; 4 restricted by default.
                        Explicit choices override defaults.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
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

                  {/* Admin Account Controls (Reset Password, Disable/Enable, Delete) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!adminApiReady}
                      onClick={() => {
                        setShowResetBox((v) => !v)
                        setShowDeleteBox(false)
                        if (!resetTempPassword) setResetTempPassword(generateStrongTempPassword())
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 border border-amber-500/30 text-amber-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3" /> Reset Password
                    </button>
                    <button
                      type="button"
                      disabled={!adminApiReady || togglingDisable}
                      onClick={handleToggleDisable}
                      className={`px-2.5 py-1 rounded-lg disabled:opacity-40 border font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                        selectedUser.disabled
                          ? "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-200"
                          : "bg-slate-600/30 hover:bg-slate-600/50 border-white/15 text-gray-200"
                      }`}
                    >
                      {togglingDisable ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : selectedUser.disabled ? (
                        <UserCheck className="h-3 w-3" />
                      ) : (
                        <Ban className="h-3 w-3" />
                      )}
                      {selectedUser.disabled ? "Enable User" : "Disable User"}
                    </button>
                    <button
                      type="button"
                      disabled={!adminApiReady}
                      onClick={() => {
                        setShowDeleteBox((v) => !v)
                        setShowResetBox(false)
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 disabled:opacity-40 border border-rose-500/40 text-rose-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Delete User
                    </button>
                  </div>

                  {/* Inline Reset Password Panel */}
                  {showResetBox && adminApiReady && (
                    <form
                      onSubmit={handleResetPassword}
                      className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2"
                    >
                      <div className="font-bold text-amber-200 text-[11px]">
                        Set a new temporary password for {selectedUser.email} (forces password change on next sign-in):
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative flex-1 min-w-[180px]">
                          <input
                            type={showResetPass ? "text" : "password"}
                            required
                            minLength={8}
                            value={resetTempPassword}
                            onChange={(e) => setResetTempPassword(e.target.value)}
                            placeholder="New temporary password (min 8 chars)"
                            className="w-full px-2.5 py-1.5 pr-8 rounded-lg bg-black/50 border border-white/15 text-white font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowResetPass((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                          >
                            {showResetPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTempPassword(generateStrongTempPassword())
                            setShowResetPass(true)
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Wand2 className="h-3 w-3 text-amber-300" /> Generate
                        </button>
                        <button
                          type="submit"
                          disabled={resettingPass}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {resettingPass && <Loader2 className="h-3 w-3 animate-spin" />}
                          Save Temp Password
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Delete User Confirmation Panel */}
                  {showDeleteBox && adminApiReady && (
                    <form
                      onSubmit={handleDeleteUser}
                      className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 space-y-2"
                    >
                      <div className="font-black text-rose-200 flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                        Permanent Deletion Warning
                      </div>
                      <p className="text-[11px] text-rose-100/90">
                        This permanently deletes <strong>{selectedUser.email}</strong> and ALL of their
                        SLH data (vault items, exercises, workouts, documents, permissions, and auth account).
                        This cannot be undone.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="email"
                          required
                          value={deleteConfirmEmail}
                          onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                          placeholder={`Type ${selectedUser.email} to confirm`}
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-black/50 border border-rose-500/40 text-white placeholder-rose-200/40"
                        />
                        <button
                          type="submit"
                          disabled={
                            deletingUser ||
                            deleteConfirmEmail.trim().toLowerCase() !== selectedUser.email.toLowerCase()
                          }
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {deletingUser ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          Permanently Delete
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* All 20 Dashboard Apps (12 Core Apps + 8 Quick Tools, covering merged children) */}
                <div className="space-y-4 max-h-[440px] overflow-y-auto pr-1">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-blue-300 px-1">
                      Core Apps ({coreApps.length})
                    </div>
                    {coreApps.map(renderAppRow)}
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300 px-1">
                      Quick Tools ({quickTools.length})
                    </div>
                    {quickTools.map(renderAppRow)}
                  </div>

                  {integrationApps.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-white/10">
                      <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 px-1">
                        Integrations ({integrationApps.length})
                      </div>
                      {integrationApps.map(renderAppRow)}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
