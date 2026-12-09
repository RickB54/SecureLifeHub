"use client"

import React, { useState } from "react"
import { Eye, EyeOff, KeyRound, Loader2, LogOut, ShieldAlert } from "lucide-react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"

interface ForcePasswordChangeScreenProps {
  email?: string | null
  onComplete: () => Promise<void> | void
  onSignOut: () => Promise<void> | void
}

export function ForcePasswordChangeScreen({
  email,
  onComplete,
  onSignOut,
}: ForcePasswordChangeScreenProps) {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!currentPassword) {
      setError("Enter the temporary password provided by your administrator.")
      return
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.")
      return
    }
    if (newPassword === currentPassword) {
      setError("New password must be different from your temporary password.")
      return
    }

    setSaving(true)
    try {
      const { data: sessData } = await supabase.auth.getSession()
      const token = sessData?.session?.access_token
      if (!token) {
        setError("Your session expired. Please sign in again.")
        return
      }

      const res = await fetch("/api/auth/complete-password-change", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json?.error || "Could not update your password.")
        return
      }

      // Refresh session so cleared app_metadata.must_change_password is loaded immediately
      await supabase.auth.refreshSession()
      toast.success("Password updated! Welcome to Secure Life Hub.")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      await onComplete()
    } catch (err: any) {
      setError(err?.message || "Could not update your password.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#0d0d12] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#17171f] border border-white/10 p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <KeyRound className="h-6 w-6 text-amber-400" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight text-white">Create your new password</h1>
            <p className="text-xs text-gray-400">
              {email ? `Signed in as ${email}` : "First sign-in security step"}
            </p>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            You must replace your temporary password before accessing any Secure Life Hub apps or settings.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="text-gray-300 font-bold block mb-1">Temporary Password</label>
            <div className="relative">
              <input
                type={showCurrent ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter temporary password"
                className="w-full h-10 pl-3 pr-10 rounded-xl bg-black/50 border border-white/15 text-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                aria-label={showCurrent ? "Hide temporary password" : "Show temporary password"}
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="text-gray-300 font-bold block mb-1">New Password (min 8 characters)</label>
            <div className="relative">
              <input
                type={showNew ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Choose a new strong password"
                className="w-full h-10 pl-3 pr-10 rounded-xl bg-black/50 border border-white/15 text-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                aria-label={showNew ? "Hide new password" : "Show new password"}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="text-gray-300 font-bold block mb-1">Confirm New Password</label>
            <input
              type={showNew ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/15 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black tracking-wide inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Updating password..." : "Save New Password & Continue"}
          </button>
        </form>

        <div className="pt-3 border-t border-white/10 flex justify-center">
          <button
            type="button"
            onClick={() => onSignOut()}
            className="text-xs text-gray-400 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </div>
    </div>
  )
}
