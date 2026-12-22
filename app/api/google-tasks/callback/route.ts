import { NextResponse } from "next/server"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const code = url.searchParams.get("code")
  const error = url.searchParams.get("error")
  const state = url.searchParams.get("state")
  const appBaseUrl = url.origin

  if (error || !code) {
    const errorParam = encodeURIComponent(error || "missing_code")
    return NextResponse.redirect(`${appBaseUrl}/?page=todo&gtasks_error=${errorParam}`)
  }

  const params = new URLSearchParams({
    page: "todo",
    gtasks_code: code,
  })
  if (state) params.set("gtasks_state", state)
  return NextResponse.redirect(`${appBaseUrl}/?${params.toString()}`)
}
