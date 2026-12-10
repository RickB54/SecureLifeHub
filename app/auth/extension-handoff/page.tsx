"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Shield, AlertTriangle, Loader2 } from "lucide-react"

interface HandoffParams {
  tokenHash: string
  uid: string
  email: string
  next: string
}

function sanitizeNext(raw: string | null): string {
  const s = String(raw || "/").trim()
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\")) return "/"
  return s
}

export default function ExtensionHandoffPage() {
  const router = useRouter()
  const [status, setStatus] = useState<"working" | "mismatch" | "error">("working")
  const [message, setMessage] = useState("Signing you in from SecureLifeHub Extension...")
  const [currentEmail, setCurrentEmail] = useState<string>("")
  const [pending, setPending] = useState<HandoffParams | null>(null)
  const [switching, setSwitching] = useState(false)

  const completeVerifyAndRedirect = async (params: HandoffParams) => {
    setStatus("working")
    setMessage("Creating your secure web session...")
    const { error } = await supabase.auth.verifyOtp({
      token_hash: params.tokenHash,
      type: "magiclink",
    })
    if (error) {
      setStatus("error")
      setMessage(
        "This one-time sign-in link has expired or was already used. Open the link again from the extension or sign in below."
      )
      return
    }
    // Full navigation ensures AuthProvider initializes cleanly with the new persisted session
    window.location.replace(params.next)
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rawHash = window.location.hash.startsWith("#")
          ? window.location.hash.slice(1)
          : window.location.hash
        const sp = new URLSearchParams(rawHash)
        const tokenHash = sp.get("token_hash") || ""
        const uid = sp.get("uid") || ""
        const email = sp.get("email") || ""
        const next = sanitizeNext(sp.get("next"))

        // Immediately strip fragment so token never stays in browser history
        try {
          window.history.replaceState({}, "", "/auth/extension-handoff")
        } catch {}

        if (!tokenHash || !uid) {
          if (!cancelled) {
            setStatus("error")
            setMessage("Missing or invalid extension sign-in link.")
          }
          return
        }

        const params: HandoffParams = { tokenHash, uid, email, next }
        const { data: sessionData } = await supabase.auth.getSession()
        const existingUser = sessionData?.session?.user

        if (existingUser) {
          if (existingUser.id === uid) {
            // Already signed in as the exact same user — reuse web session directly
            window.location.replace(next)
            return
          }
          // Signed in as a DIFFERENT user — warn before switching!
          if (!cancelled) {
            setCurrentEmail(existingUser.email || "another account")
            setPending(params)
            setStatus("mismatch")
          }
          return
        }

        if (!cancelled) {
          await completeVerifyAndRedirect(params)
        }
      } catch {
        if (!cancelled) {
          setStatus("error")
          setMessage("Could not complete sign-in handoff. Please sign in normally.")
        }
      }
    })()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleConfirmSwitch = async () => {
    if (!pending) return
    setSwitching(true)
    try {
      await supabase.auth.signOut()
      await completeVerifyAndRedirect(pending)
    } catch {
      setStatus("error")
      setMessage("Could not switch accounts. Please sign in normally.")
    } finally {
      setSwitching(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            {status === "mismatch" ? (
              <AlertTriangle className="h-5 w-5 text-amber-400" />
            ) : status === "working" ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Shield className="h-5 w-5 text-rose-400" />
            )}
          </div>
          <div>
            <h1 className="text-base font-black text-white">
              {status === "mismatch"
                ? "Different Account Signed In"
                : status === "error"
                ? "Extension Sign-In Expired"
                : "SecureLifeHub Sign-In"}
            </h1>
            <p className="text-xs text-slate-400">One-time extension handoff</p>
          </div>
        </div>

        {status === "working" && (
          <p className="text-sm text-slate-300 leading-relaxed">{message}</p>
        )}

        {status === "mismatch" && pending && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-100 leading-relaxed space-y-1.5">
              <p>
                This browser is currently signed in to SecureLifeHub as{" "}
                <strong className="text-white">{currentEmail}</strong>.
              </p>
              <p>
                The extension link you clicked belongs to{" "}
                <strong className="text-white">{pending.email}</strong>.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={switching}
                onClick={handleConfirmSwitch}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                {switching ? "Switching..." : `Switch to ${pending.email}`}
              </button>
              <button
                type="button"
                disabled={switching}
                onClick={() => router.replace("/")}
                className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancel (Stay as {currentEmail})
              </button>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-3">
            <p className="text-xs text-rose-200 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Go to SecureLifeHub
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
