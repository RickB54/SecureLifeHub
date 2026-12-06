import { NextRequest, NextResponse } from "next/server"

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i
const THIRTY_DAYS_SEC = 60 * 60 * 24 * 30 // 2,592,000 seconds

/**
 * Server-side favicon proxy for Vault website icons.
 * - Browser calls `/api/vault-favicon?domain=example.com` and NEVER contacts Google directly.
 * - Caches responses for 30 days (`Cache-Control: public, max-age=2592000, immutable`).
 * - Strictly validates public hostnames to prevent SSRF / private-network probing.
 */
export async function GET(request: NextRequest) {
  const rawDomain = (request.nextUrl.searchParams.get("domain") || "").trim().toLowerCase()
  const cleaned = rawDomain.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].split(":")[0]

  if (
    !cleaned ||
    cleaned.length > 253 ||
    cleaned === "localhost" ||
    cleaned.endsWith(".local") ||
    cleaned.endsWith(".internal") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(cleaned) ||
    !DOMAIN_RE.test(cleaned)
  ) {
    return new NextResponse(null, { status: 400 })
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)

  try {
    const upstreamUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(cleaned)}&sz=32`
    const upstream = await fetch(upstreamUrl, {
      signal: controller.signal,
      next: { revalidate: THIRTY_DAYS_SEC },
    })

    if (!upstream.ok) {
      return new NextResponse(null, { status: 404 })
    }

    const contentType = upstream.headers.get("content-type") || "image/png"
    const body = await upstream.arrayBuffer()

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": `public, max-age=${THIRTY_DAYS_SEC}, s-maxage=${THIRTY_DAYS_SEC}, immutable`,
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch {
    return new NextResponse(null, { status: 404 })
  } finally {
    clearTimeout(timer)
  }
}
