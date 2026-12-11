import { NextResponse } from "next/server"
import { verifySignedInCaller } from "@/lib/supabase-admin"

// Lightweight in-memory rate limiter: max 10 handoffs per 60s per key
const RATE_WINDOW_MS = 60_000
const RATE_MAX = 10
const rateBuckets = new Map<string, number[]>()

function isRateLimited(key: string): boolean {
  const now = Date.now()
  const list = (rateBuckets.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS)
  if (list.length >= RATE_MAX) {
    rateBuckets.set(key, list)
    return true
  }
  list.push(now)
  rateBuckets.set(key, list)
  return false
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || ""
  const allowed =
    origin.startsWith("chrome-extension://") ||
    origin === "http://localhost:3005" ||
    origin === "https://securelifehub.netlify.app"
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "https://securelifehub.netlify.app",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Cache-Control": "no-store, max-age=0",
  }
}

function sanitizeNextPath(raw: unknown): string {
  const s = String(raw || "/").trim()
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\")) return "/"
  return s
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders(req) })
}

export async function POST(req: Request) {
  const headers = getCorsHeaders(req)
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown"
    if (isRateLimited(`ip:${ip}`)) {
      return NextResponse.json(
        { error: "Too many sign-in handoff requests. Wait a minute and try again." },
        { status: 429, headers }
      )
    }

    const { user, admin } = await verifySignedInCaller(req)

    if (isRateLimited(`user:${user.id}`)) {
      return NextResponse.json(
        { error: "Too many sign-in handoff requests. Wait a minute and try again." },
        { status: 429, headers }
      )
    }

    // Re-check live user status (disabled/banned or must_change_password)
    const { data: fullUserData, error: fetchErr } = await admin.auth.admin.getUserById(user.id)
    if (fetchErr || !fullUserData?.user) {
      return NextResponse.json({ error: "Could not verify account status." }, { status: 403, headers })
    }
    const fullUser = fullUserData.user
    const bannedUntil = (fullUser as any).banned_until
    if (bannedUntil && new Date(bannedUntil).getTime() > Date.now()) {
      return NextResponse.json(
        { error: "This account is disabled. Contact your administrator." },
        { status: 403, headers }
      )
    }
    if (fullUser.app_metadata?.must_change_password === true) {
      return NextResponse.json(
        { error: "You must set a new password in the web app before using extension handoff." },
        { status: 403, headers }
      )
    }
    if (!fullUser.email) {
      return NextResponse.json({ error: "Account has no email address." }, { status: 400, headers })
    }

    const body = await req.json().catch(() => ({}))
    const mode = body?.mode === "web_to_ext" ? "web_to_ext" : "ext_to_web"
    const nextPath = sanitizeNextPath(body?.next)

    // Generate a single-use, short-lived magic-link OTP hashed_token for this exact user only.
    // No refresh token is shared, and no password is stored or transmitted.
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: fullUser.email,
    })

    const hashedToken = linkData?.properties?.hashed_token
    if (linkErr || !hashedToken) {
      return NextResponse.json(
        { error: linkErr?.message || "Could not create one-time sign-in link." },
        { status: 500, headers }
      )
    }

    if (mode === "web_to_ext") {
      return NextResponse.json(
        {
          ok: true,
          tokenHash: hashedToken,
          uid: fullUser.id,
          email: fullUser.email,
        },
        { status: 200, headers }
      )
    }

    // Build handoff URL using the URL fragment (#) so the one-time token never hits server logs
    // or Referer headers, and is immediately stripped from browser history on load.
    const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
    const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host")?.trim()
    const reqUrl = new URL(req.url)
    const proto = fwdProto || reqUrl.protocol.replace(":", "") || "https"
    const host = fwdHost || reqUrl.host
    const baseOrigin = `${proto}://${host}`
    const fragment = new URLSearchParams({
      token_hash: hashedToken,
      uid: fullUser.id,
      email: fullUser.email,
      next: nextPath,
    }).toString()

    return NextResponse.json(
      {
        ok: true,
        handoffUrl: `${baseOrigin}/auth/extension-handoff#${fragment}`,
      },
      { status: 200, headers }
    )
  } catch (err: any) {
    const status = err?.status || 500
    return NextResponse.json(
      { error: err?.message || "Unauthorized" },
      { status, headers }
    )
  }
}
