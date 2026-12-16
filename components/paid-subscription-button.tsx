"use client"

import { useRouter } from "next/navigation"
import { CreditCard } from "lucide-react"

interface PaidSubscriptionButtonProps {
  returnTo: string
  category?: string
  name?: string
  account?: string
  notes?: string
  paymentMethod?: string
  compact?: boolean
  className?: string
  label?: string
}

/**
 * Reusable "Paid" quick-action button for any SLH app.
 * Opens the Subscriptions page with the Add Service modal pre-filled and
 * automatically returns to `returnTo` when the user saves or cancels.
 */
export function PaidSubscriptionButton({
  returnTo,
  category,
  name,
  account,
  notes,
  paymentMethod,
  compact = false,
  className = "",
  label = "Paid",
}: PaidSubscriptionButtonProps) {
  const router = useRouter()

  const handleClick = () => {
    const params = new URLSearchParams()
    params.set("page", "type-subscriptions")
    params.set("add", "1")
    params.set("returnTo", returnTo)
    if (category) params.set("category", category)
    if (name) params.set("name", name)
    if (account) params.set("account", account)
    if (notes) params.set("notes", notes)
    if (paymentMethod) params.set("paymentMethod", paymentMethod)
    router.push(`/?${params.toString()}`, { scroll: false })
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      title="Add a paid subscription (returns to this page when done)"
      aria-label="Add paid subscription"
      style={{ width: "auto", minWidth: "fit-content", borderRadius: "0.75rem", paddingLeft: compact ? "0.625rem" : "0.75rem", paddingRight: compact ? "0.625rem" : "0.75rem" }}
      className={`${
        compact ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-xs"
      } rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 hover:text-emerald-100 font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors shrink-0 ${className}`}
    >
      <CreditCard className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
      <span>{label}</span>
    </button>
  )
}
