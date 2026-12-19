"use client"

import React from "react"
import { Lock } from "lucide-react"

export function AppDisabledScreen({
  appName,
  onBack,
}: {
  appName?: string
  onBack?: () => void
}) {
  return (
    <div
      data-testid="app-disabled-screen"
      className="min-h-[50vh] flex flex-col items-center justify-center p-6 text-center space-y-3"
    >
      <div className="h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-black text-white">
        {appName ? `${appName} isn't enabled` : "App not enabled"}
      </h2>
      <p className="text-sm text-slate-300 max-w-md">
        This app isn&apos;t enabled for your account. Ask Rick.
      </p>
      <p className="text-xs text-slate-500 max-w-md">
        Any existing data you saved in this app is untouched and will return if it is re-enabled.
      </p>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
        >
          Back to Dashboard
        </button>
      )}
    </div>
  )
}
