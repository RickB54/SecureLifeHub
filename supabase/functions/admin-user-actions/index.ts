// Supabase Edge Function: admin-user-actions
// Uses ONLY Supabase's auto-provided env vars inside the function.
// Verifies caller JWT email === rberube54@gmail.com AND email_confirmed_at IS NOT NULL.
// Never logs passwords or secrets.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const ADMIN_EMAIL = "rberube54@gmail.com"
const ALLOWED_ACTIONS = new Set([
  "set_temp_password",
  "create_user",
  "sign_out_everywhere",
  "disable_account",
  "enable_account",
  "confirm_email",
  "resend_confirmation",
  "invite_user",
  "delete_user",
])

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CALL_TIMESTAMPS: number[] = []

function checkRateLimit(): boolean {
  const now = Date.now()
  while (CALL_TIMESTAMPS.length > 0 && now - CALL_TIMESTAMPS[0] > 60_000) {
    CALL_TIMESTAMPS.shift()
  }
  if (CALL_TIMESTAMPS.length >= 10) return false
  CALL_TIMESTAMPS.push(now)
  return true
}

function generateTempPassword(length = 16): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?"
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  let out = ""
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length]
  }
  return out
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  })
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || ""
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || ""
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "Server configuration missing" }, 500)
  }

  const authHeader = req.headers.get("Authorization") || ""
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: userData, error: userErr } = await callerClient.auth.getUser()
  const caller = userData?.user
  if (
    userErr ||
    !caller ||
    String(caller.email || "").toLowerCase() !== ADMIN_EMAIL ||
    !caller.email_confirmed_at
  ) {
    return json({ error: "Forbidden: admin access required" }, 403)
  }

  if (!checkRateLimit()) {
    return json({ error: "Rate limit exceeded (10 calls/minute)" }, 429)
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ error: "Invalid JSON body" }, 400)
  }

  const action = String(body?.action || "")
  if (!ALLOWED_ACTIONS.has(action)) {
    return json({ error: "Unsupported action" }, 400)
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const writeAudit = async (targetUserId: string | null, targetEmail: string | null, detail: string, ok: boolean) => {
    try {
      await adminClient.from("admin_audit_log").insert({
        action,
        target_user_id: targetUserId,
        target_email: targetEmail,
        detail,
        ok,
      })
    } catch {}
  }

  // Invite does not require an existing target user_id
  if (action === "invite_user") {
    const email = String(body?.email || "").trim().toLowerCase()
    const disabledAppIds = Array.isArray(body?.disabled_app_ids) ? body.disabled_app_ids.map(String) : []
    if (!email || !email.includes("@")) return json({ error: "Valid email required" }, 400)
    const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email)
    if (!error && data?.user?.id && disabledAppIds.length > 0) {
      const nowIso = new Date().toISOString()
      await adminClient.from("user_app_access").upsert(
        disabledAppIds.map((app_id: string) => ({
          user_id: data.user!.id,
          app_id,
          enabled: false,
          updated_at: nowIso,
        })),
        { onConflict: "user_id,app_id" }
      )
    }
    await writeAudit(data?.user?.id || null, email, error ? error.message : "Invite sent", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, user_id: data?.user?.id, message: `Invited ${email}` })
  }

  // Create user directly with email_confirm=true and server-generated 16-char temporary password
  if (action === "create_user") {
    const email = String(body?.email || "").trim().toLowerCase()
    const firstName = String(body?.first_name || "").trim().slice(0, 60)
    const disabledAppIds = Array.isArray(body?.disabled_app_ids) ? body.disabled_app_ids.map(String) : []
    if (!email || !email.includes("@")) return json({ error: "Valid email required" }, 400)
    const tempPassword = generateTempPassword(16)
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: firstName ? { first_name: firstName } : {},
      app_metadata: { must_change_password: true },
    })
    if (error || !data?.user?.id) {
      await writeAudit(null, email, error?.message || "Create user failed", false)
      return json({ error: error?.message || "Create user failed" }, 400)
    }
    if (disabledAppIds.length > 0) {
      const nowIso = new Date().toISOString()
      await adminClient.from("user_app_access").upsert(
        disabledAppIds.map((app_id: string) => ({
          user_id: data.user!.id,
          app_id,
          enabled: false,
          updated_at: nowIso,
        })),
        { onConflict: "user_id,app_id" }
      )
    }
    await writeAudit(data.user.id, email, "User created with temporary password", true)
    // Return temporary password ONCE; never stored or logged
    return json({ ok: true, user_id: data.user.id, temp_password: tempPassword, must_change_password: true })
  }

  const targetUserId = String(body?.target_user_id || "")
  if (!UUID_RE.test(targetUserId)) {
    return json({ error: "Valid target_user_id required" }, 400)
  }

  // Never act on the admin's own account
  if (targetUserId === caller.id) {
    await writeAudit(targetUserId, caller.email || null, "Blocked self-action", false)
    return json({ error: "Cannot run this action on the admin account" }, 400)
  }

  const { data: targetData, error: targetErr } = await adminClient.auth.admin.getUserById(targetUserId)
  if (targetErr || !targetData?.user) {
    return json({ error: "Target user not found" }, 404)
  }
  const targetUser = targetData.user
  const targetEmail = targetUser.email || null

  if (String(targetEmail || "").toLowerCase() === ADMIN_EMAIL) {
    return json({ error: "Cannot act on the primary admin account" }, 400)
  }

  if (action === "set_temp_password") {
    const tempPassword = generateTempPassword(16)
    const mustChange = body?.require_change !== false
    const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
      password: tempPassword,
      app_metadata: { ...(targetUser.app_metadata || {}), must_change_password: mustChange },
    })
    await writeAudit(targetUserId, targetEmail, error ? error.message : "Temporary password set", !error)
    if (error) return json({ error: error.message }, 400)
    // Returned ONCE in response; never stored or logged
    return json({ ok: true, temp_password: tempPassword, must_change_password: mustChange })
  }

  if (action === "sign_out_everywhere") {
    const { error } = await adminClient.auth.admin.signOut(targetUserId, "global")
    await writeAudit(targetUserId, targetEmail, error ? error.message : "Signed out all sessions", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, message: "Signed out everywhere" })
  }

  if (action === "disable_account") {
    const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
      ban_duration: "876000h",
    })
    await writeAudit(targetUserId, targetEmail, error ? error.message : "Account disabled", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, message: "Account disabled" })
  }

  if (action === "enable_account") {
    const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
      ban_duration: "none",
    })
    await writeAudit(targetUserId, targetEmail, error ? error.message : "Account enabled", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, message: "Account enabled" })
  }

  if (action === "confirm_email") {
    const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
      email_confirm: true,
    })
    await writeAudit(targetUserId, targetEmail, error ? error.message : "Email confirmed manually", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, message: "Email confirmed" })
  }

  if (action === "resend_confirmation") {
    if (!targetEmail) return json({ error: "Target user has no email" }, 400)
    const { error } = await adminClient.auth.resend({ type: "signup", email: targetEmail })
    await writeAudit(targetUserId, targetEmail, error ? error.message : "Confirmation email resent", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, message: "Confirmation email resent" })
  }

  if (action === "delete_user") {
    const confirmEmail = String(body?.confirm_email || "").trim().toLowerCase()
    if (!targetEmail || confirmEmail !== targetEmail.toLowerCase()) {
      return json({ error: "Typed email does not match user email" }, 400)
    }
    // Remove user's activity/access/notes metadata first
    await adminClient.from("user_activity_daily").delete().eq("user_id", targetUserId)
    await adminClient.from("user_sessions").delete().eq("user_id", targetUserId)
    await adminClient.from("admin_user_notes").delete().or(`to_user_id.eq.${targetUserId},from_user_id.eq.${targetUserId}`)
    await adminClient.from("admin_user_size_cache").delete().eq("user_id", targetUserId)
    await adminClient.from("admin_user_flags").delete().eq("user_id", targetUserId)
    await adminClient.from("user_app_access").delete().eq("user_id", targetUserId)

    const { error } = await adminClient.auth.admin.deleteUser(targetUserId)
    await writeAudit(targetUserId, targetEmail, error ? error.message : "User deleted", !error)
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true, message: `Deleted ${targetEmail}` })
  }

  return json({ error: "Unhandled action" }, 400)
})
