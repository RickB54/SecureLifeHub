// Shared subscription cancel-countdown helpers (no React/Supabase imports, unit-testable).

export interface SubscriptionCountdownItem {
  id: string
  name: string
  renewalDate: string
  daysLeft: number
  label: string
  urgency: "red" | "amber" | "normal"
  cost: number
  billingCycle: string
}

/**
 * Exact date-diff calculation shared by Subscriptions page and Dashboard alerts.
 * Splits YYYY-MM-DD strings directly to avoid UTC timezone drift, and applies optional cancelBeforeDays offset.
 */
export function computeSubscriptionCancelDays(
  renewalDate?: string | null,
  cancelBeforeDays?: number | null,
  now: Date = new Date()
): number | null {
  if (!renewalDate) return null
  const raw = String(renewalDate).trim()
  if (!raw) return null

  let target: Date
  const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (ymdMatch) {
    target = new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]))
  } else {
    target = new Date(raw)
  }
  if (Number.isNaN(target.getTime())) return null

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  target.setHours(0, 0, 0, 0)
  const rawDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  const offset = Math.max(0, Math.floor(Number(cancelBeforeDays) || 0))
  return rawDays - offset
}

export function formatCancelCountdown(days: number): string {
  if (days === 0) return "Renews today"
  if (days < 0) return `${Math.abs(days)}d ago`
  return `${days}d left to cancel`
}

export function getCancelCountdownUrgency(days: number): "red" | "amber" | "normal" {
  if (days <= 3) return "red"
  if (days <= 7) return "amber"
  return "normal"
}

export interface RawSubscriptionLike {
  id?: string
  title?: string
  name?: string
  type?: string
  category?: string
  item_metadata?: Record<string, any>
  renewalDate?: string
  renewal_date?: string
  nextBillingDate?: string
  dueDate?: string
  cancelBeforeDays?: number
  cancel_before_days?: number
  status?: string
  cost?: number | string
  billingCycle?: string
  billing_cycle?: string
}

/**
 * Computes subscriptions renewing within `maxDays` (default 14), soonest first,
 * deduplicated across already-loaded Vault records, cached hydrated subscriptions, and local Paid Services.
 */
export function getRenewingSoonSubscriptions(
  sources: RawSubscriptionLike[],
  maxDays: number = 14,
  now: Date = new Date()
): SubscriptionCountdownItem[] {
  const seen = new Set<string>()
  const out: SubscriptionCountdownItem[] = []

  for (const item of sources || []) {
    if (!item) continue
    const meta = item.item_metadata || {}
    const name = String(item.title || item.name || "").trim()
    if (!name) continue

    const status = String(meta.status || item.status || "Active").toLowerCase()
    if (status === "cancelled" || status === "canceled" || status === "paused" || status === "inactive") {
      continue
    }

    const renewalDate =
      meta.renewal_date ||
      meta.renewalDate ||
      meta.nextBillingDate ||
      meta.dueDate ||
      item.renewal_date ||
      item.renewalDate ||
      item.nextBillingDate ||
      item.dueDate ||
      ""

    if (!renewalDate) continue

    const cancelOffset = meta.cancel_before_days ?? meta.cancelBeforeDays ?? item.cancel_before_days ?? item.cancelBeforeDays ?? 0
    const daysLeft = computeSubscriptionCancelDays(renewalDate, cancelOffset, now)
    if (daysLeft === null || daysLeft < 0 || daysLeft > maxDays) continue

    const dedupeKey = `${name.toLowerCase()}::${String(renewalDate).slice(0, 10)}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    out.push({
      id: String(item.id || dedupeKey),
      name,
      renewalDate: String(renewalDate),
      daysLeft,
      label: `${name}: ${formatCancelCountdown(daysLeft)}`,
      urgency: getCancelCountdownUrgency(daysLeft),
      cost: Number(meta.cost ?? item.cost ?? 0) || 0,
      billingCycle: String(meta.billing_cycle || item.billing_cycle || item.billingCycle || "Monthly"),
    })
  }

  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name))
}
