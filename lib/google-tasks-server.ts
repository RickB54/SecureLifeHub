import { SupabaseClient } from "@supabase/supabase-js"
import { refreshGoogleToken } from "./google-calendar"
import { GOOGLE_TASKS_SCOPE } from "./google-tasks-helpers"

export function getGoogleTasksRedirectUri(requestOrigin?: string): string {
  const baseUrl = requestOrigin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  return `${baseUrl.replace(/\/$/, "")}/api/google-tasks/callback`
}

/**
 * Incremental consent OAuth URL requesting ONLY the Google Tasks scope.
 * Never requests calendar scopes here, and never touches calendar OAuth.
 */
export function getGoogleTasksAuthUrl(redirectUri: string, userId: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured in environment variables.")
  }
  const statePayload = Buffer.from(JSON.stringify({ userId, scope: "tasks", ts: Date.now() })).toString("base64url")
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_TASKS_SCOPE,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state: statePayload,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

export async function getValidGoogleTasksAccessToken(
  supabase: SupabaseClient,
  userId: string
): Promise<string> {
  const { data: tokenRow, error } = await supabase
    .from("user_google_tasks_tokens")
    .select("access_token, refresh_token, expires_at")
    .eq("user_id", userId)
    .maybeSingle()

  if (error || !tokenRow) {
    const err = new Error("Google Tasks is not connected for this account.") as any
    err.code = "NOT_CONNECTED"
    err.status = 401
    throw err
  }

  if (tokenRow.expires_at - Date.now() > 60_000) {
    return tokenRow.access_token
  }

  if (!tokenRow.refresh_token) {
    const err = new Error("Google Tasks session expired. Please reconnect.") as any
    err.code = "TOKEN_EXPIRED"
    err.status = 401
    throw err
  }

  try {
    const refreshed = await refreshGoogleToken(tokenRow.refresh_token)
    const newExpiresAt = Date.now() + refreshed.expires_in * 1000
    await supabase
      .from("user_google_tasks_tokens")
      .update({
        access_token: refreshed.access_token,
        expires_at: newExpiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
    return refreshed.access_token
  } catch (refreshErr: any) {
    if (refreshErr?.isRevoked) {
      await supabase.from("user_google_tasks_tokens").delete().eq("user_id", userId)
    }
    const err = new Error("Google Tasks session expired. Please reconnect.") as any
    err.code = "TOKEN_EXPIRED"
    err.status = 401
    throw err
  }
}

export interface GoogleTaskListItem {
  id: string
  title: string
}

export async function fetchGoogleTaskLists(accessToken: string): Promise<GoogleTaskListItem[]> {
  const res = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=100", {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data?.error?.message || "Failed to load Google Task lists") as any
    err.status = res.status
    throw err
  }
  return Array.isArray(data.items)
    ? data.items.map((l: any) => ({ id: String(l.id), title: String(l.title || "My Tasks") }))
    : []
}

export async function createGoogleTaskList(accessToken: string, title: string): Promise<GoogleTaskListItem> {
  const res = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || "Failed to create Google Task list")
  }
  return { id: String(data.id), title: String(data.title || title) }
}

export async function fetchGoogleTasksInList(
  accessToken: string,
  taskListId: string,
  includeCompleted = true
): Promise<any[]> {
  const params = new URLSearchParams({
    maxResults: "100",
    showCompleted: includeCompleted ? "true" : "false",
    showHidden: includeCompleted ? "true" : "false",
    showDeleted: "true",
  })
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data?.error?.message || "Failed to load Google Tasks") as any
    err.status = res.status
    throw err
  }
  return Array.isArray(data.items) ? data.items : []
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  payload: { title: string; notes?: string; due?: string; status?: "needsAction" | "completed" },
  parentGoogleTaskId?: string
): Promise<{ id: string; updated?: string }> {
  const qs = parentGoogleTaskId ? `?parent=${encodeURIComponent(parentGoogleTaskId)}` : ""
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks${qs}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || "Google Tasks did not confirm the new task.")
  }
  return { id: String(data.id), updated: data.updated }
}

export async function updateGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  payload: { title?: string; notes?: string; due?: string | null; status?: "needsAction" | "completed" }
): Promise<{ id: string; updated?: string }> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || "Google Tasks update failed.")
  }
  return { id: String(data.id), updated: data.updated }
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  )
  if (!res.ok && res.status !== 204 && res.status !== 404 && res.status !== 410) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data?.error?.message || "Failed to delete task in Google Tasks.")
  }
}
