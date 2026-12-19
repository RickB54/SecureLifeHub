"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Eye, EyeOff } from "lucide-react"
import { supabase } from "@/lib/supabase"

export default function ResetPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [linkStatus, setLinkStatus] = useState<"checking" | "ready" | "expired">("checking")
  const [resendEmail, setResendEmail] = useState("")
  const [resendMsg, setResendMsg] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
        setLinkStatus("ready")
      }
    })

    const checkUrl = async () => {
      const hash = window.location.hash || ""
      const params = new URLSearchParams(window.location.search)
      const hashParams = new URLSearchParams(hash.replace(/^#/, ""))

      if (hashParams.get("error") || params.get("error")) {
        if (active) setLinkStatus("expired")
        return
      }

      const code = params.get("code")
      if (code) {
        const { error: exErr } = await supabase.auth.exchangeCodeForSession(code)
        if (!active) return
        if (exErr) setLinkStatus("expired")
        else setLinkStatus("ready")
        return
      }

      const isRecoveryHash = hashParams.get("type") === "recovery" || params.get("type") === "recovery"
      const { data } = await supabase.auth.getSession()
      if (!active) return
      if (data.session || isRecoveryHash) {
        setLinkStatus("ready")
      } else {
        setLinkStatus("expired")
      }
    }

    void checkUrl()

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const strengthHint =
    password.length === 0
      ? ""
      : password.length < 8
        ? "Too short (use at least 8 characters)"
        : /[A-Z]/.test(password) && /[0-9]/.test(password) && password.length >= 12
          ? "Strong password"
          : "Good (add uppercase, numbers, or more length)"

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
    // Clear URL hash/query so recovery state does not re-trigger
    try {
      window.history.replaceState({}, document.title, "/reset-password")
    } catch {}
    setDone(true)
  }

  const handleSendNewLink = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resendEmail.trim()) return
    await supabase.auth.resetPasswordForEmail(resendEmail.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setResendMsg("If that email has an account, a reset link is on its way.")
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
              onClick={() => router.replace("/")}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer"
            >
              Continue to SecureLifeHub
            </button>
          </div>
        ) : linkStatus === "checking" ? (
          <p className="text-xs text-slate-400">Checking your reset link...</p>
        ) : linkStatus === "expired" ? (
          <div className="space-y-3 text-xs">
            <p className="text-amber-300">
              This reset link has expired or was already used. Request a new link below.
            </p>
            <form onSubmit={handleSendNewLink} className="space-y-2">
              <input
                type="email"
                required
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                placeholder="Your account email"
                aria-label="Account email for new reset link"
                className="w-full h-9 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
              <button
                type="submit"
                className="w-full h-9 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold cursor-pointer"
              >
                Send a new link
              </button>
            </form>
            {resendMsg && <p className="text-emerald-300">{resendMsg}</p>}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-400">New password</span>
              <div className="relative">
                <input
                  type={showPw ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-label="New password"
                  className="w-full h-9 pl-3 pr-9 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {strengthHint && <p className="text-[11px] text-slate-400">{strengthHint}</p>}
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">Confirm new password</span>
              <input
                type={showPw ? "text" : "password"}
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
