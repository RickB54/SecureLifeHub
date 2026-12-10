import fs from "fs"
import path from "path"
import { NextResponse } from "next/server"
import { verifySignedInCaller } from "@/lib/supabase-admin"

export const runtime = "nodejs"

export async function GET(req: Request) {
  try {
    const { user, admin } = await verifySignedInCaller(req)

    // Verify account is active and not pending forced password change
    const { data: fullUserData, error: fetchErr } = await admin.auth.admin.getUserById(user.id)
    if (fetchErr || !fullUserData?.user) {
      return NextResponse.json({ error: "Could not verify account status." }, { status: 403 })
    }
    const fullUser = fullUserData.user
    const bannedUntil = (fullUser as any).banned_until
    if (bannedUntil && new Date(bannedUntil).getTime() > Date.now()) {
      return NextResponse.json({ error: "Account is disabled." }, { status: 403 })
    }
    if (fullUser.app_metadata?.must_change_password === true) {
      return NextResponse.json(
        { error: "Complete your password change before downloading the extension." },
        { status: 403 }
      )
    }

    const privateDir = path.join(process.cwd(), "private-assets")
    const zipPath = path.join(privateDir, "SLH-Extension-latest.zip")
    const metaPath = path.join(privateDir, "extension-meta.json")

    if (!fs.existsSync(zipPath)) {
      return NextResponse.json(
        { error: "Extension package is not built yet. Run `npm run package` in extension/." },
        { status: 404 }
      )
    }

    let fileName = "SLH-Extension.zip"
    let version = "2.1.0"
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"))
        if (meta?.fileName) fileName = String(meta.fileName).replace(/[^0-9A-Za-z._-]/g, "")
        if (meta?.version) version = String(meta.version)
      } catch {}
    }

    const zipBytes = fs.readFileSync(zipPath)
    return new NextResponse(zipBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(zipBytes.length),
        "X-Extension-Version": version,
        "Cache-Control": "private, no-store, max-age=0",
      },
    })
  } catch (err: any) {
    const status = err?.status || 401
    return NextResponse.json(
      { error: err?.message || "Sign in required to download the extension." },
      { status }
    )
  }
}
