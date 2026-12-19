"use client"

import React, { useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

export default function ResetPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 8) {
      setError("Password must be at least 8 characters.")
      return
    }
    if (password !== confirm) {
      setError("Passwords do not match.")
      return
    }
    setSaving(true)
    const { error: updateErr } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (updateErr) {
      setError(updateErr.message)
      return
    }
    setDone(true)
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4">
        <h1 className="text-lg font-black">Choose a new password</h1>
        {done ? (
          <div className="space-y-3 text-sm text-emerald-300">
            <p>Your password has been updated.</p>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer"
            >
              Return to SecureLifeHub
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-400">New password</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-label="New password"
                className="w-full h-9 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">Confirm new password</span>
              <input
                type="password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-label="Confirm new password"
                className="w-full h-9 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </label>
            {error && (
              <div className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-rose-200">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={saving}
              className="w-full h-9 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 font-black cursor-pointer"
            >
              {saving ? "Updating..." : "Update password"}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
