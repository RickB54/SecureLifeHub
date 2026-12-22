import { NextResponse } from "next/server"
import { getAuthenticatedSupabase } from "@/lib/supabase-server"
import {
  createGoogleTask,
  createGoogleTaskList,
  deleteGoogleTask,
  fetchGoogleTaskLists,
  fetchGoogleTasksInList,
  getValidGoogleTasksAccessToken,
  updateGoogleTask,
} from "@/lib/google-tasks-server"
import {
  isMedicationOrPillboxTask,
  mergeGoogleDuePreservingSlhTime,
  planGoogleTasksSync,
  toGoogleTasksDue,
  type GoogleTasksSyncDirection,
  type SyncableSlhTask,
} from "@/lib/google-tasks-helpers"

const SYNC_ITEM_COLS =
  "id,user_id,list_id,title,notes,status,priority,is_starred,due_date,due_time,subtasks,updated_at,deleted_at,google_task_id,google_task_list_id,google_synced_at"

export async function POST(req: Request) {
  try {
    const { supabase, userId } = await getAuthenticatedSupabase(req)
    const body = await req.json().catch(() => ({}))
    const action = String(body?.action || "sync")

    const accessToken = await getValidGoogleTasksAccessToken(supabase, userId)

    // Single-task fast push after saving a synced task in SLH (one small call)
    if (action === "push_single") {
      const taskId = String(body?.taskId || "").trim()
      if (!taskId) {
        return NextResponse.json({ error: "taskId is required" }, { status: 400 })
      }
      const { data: task, error: fetchErr } = await supabase
        .from("todo_items")
        .select(SYNC_ITEM_COLS)
        .eq("user_id", userId)
        .eq("id", taskId)
        .maybeSingle()

      if (fetchErr || !task) {
        return NextResponse.json({ error: "Task not found" }, { status: 404 })
      }
      if (isMedicationOrPillboxTask(task)) {
        return NextResponse.json({ success: true, skipped: true, reason: "med_excluded" })
      }
      if (!task.google_task_id || !task.google_task_list_id) {
        return NextResponse.json({ success: true, skipped: true, reason: "not_mapped" })
      }

      if (task.deleted_at) {
        await deleteGoogleTask(accessToken, task.google_task_list_id, task.google_task_id)
      } else {
        const confirmed = await updateGoogleTask(
          accessToken,
          task.google_task_list_id,
          task.google_task_id,
          {
            title: task.title,
            notes: task.notes || undefined,
            due: toGoogleTasksDue(task.due_date) || null,
            status: task.status === "completed" ? "completed" : "needsAction",
          }
        )
        await supabase
          .from("todo_items")
          .update({ google_synced_at: confirmed.updated || new Date().toISOString() })
          .eq("user_id", userId)
          .eq("id", task.id)
      }
      return NextResponse.json({ success: true, syncedAt: new Date().toISOString() })
    }

    // Full sync (on "Sync now" or To-Do page open cooldown)
    const direction: GoogleTasksSyncDirection =
      body?.direction === "google_to_slh" || body?.direction === "slh_to_google"
        ? body.direction
        : "two_way"
    const includeCompletedDays =
      typeof body?.includeCompletedDays === "number" ? body.includeCompletedDays : 30
    const firstSyncCompleted = Boolean(body?.firstSyncCompleted)
    const confirmDeletes = Boolean(body?.confirmDeletes)
    const listMappings: Record<string, string> =
      body?.listMappings && typeof body.listMappings === "object" ? body.listMappings : {}
    const syncedListIds: string[] = Array.isArray(body?.syncedListIds) ? body.syncedListIds : []

    const [slhListsRes, slhItemsRes, googleLists] = await Promise.all([
      supabase.from("todo_lists").select("id,name").eq("user_id", userId),
      supabase.from("todo_items").select(SYNC_ITEM_COLS).eq("user_id", userId),
      fetchGoogleTaskLists(accessToken),
    ])

    const slhLists = (slhListsRes.data || []) as Array<{ id: string; name: string }>
    const allSlhItems = (slhItemsRes.data || []) as unknown as SyncableSlhTask[]

    // Build list targets: Inbox ("__inbox__") + each SLH list (filtered by syncedListIds if specified)
    const candidateSlhLists: Array<{ key: string; listId: string | null; name: string }> = [
      { key: "__inbox__", listId: null, name: "Inbox" },
      ...slhLists.map((l) => ({ key: l.id, listId: l.id, name: l.name })),
    ].filter((entry) => syncedListIds.length === 0 || syncedListIds.includes(entry.key))

    const resolvedMappings: Record<string, string> = { ...listMappings }
    const defaultGoogleList = googleLists[0] || null

    let added = 0
    let updated = 0
    let deleted = 0
    let conflicts = 0
    const pendingDeletes: Array<{ side: "google" | "slh"; title: string }> = []

    const syncTimestamp = new Date().toISOString()

    for (const entry of candidateSlhLists) {
      let targetGoogleListId = resolvedMappings[entry.key]
      if (!targetGoogleListId || targetGoogleListId === "__auto__") {
        // Match existing Google list by name, or create matching list (Inbox uses default Google list)
        if (entry.key === "__inbox__" && defaultGoogleList) {
          targetGoogleListId = defaultGoogleList.id
        } else {
          const existingByName = googleLists.find(
            (gl) => gl.title.toLowerCase() === entry.name.toLowerCase()
          )
          if (existingByName) {
            targetGoogleListId = existingByName.id
          } else {
            const createdList = await createGoogleTaskList(accessToken, entry.name)
            googleLists.push(createdList)
            targetGoogleListId = createdList.id
          }
        }
        resolvedMappings[entry.key] = targetGoogleListId
      }

      const slhForList = allSlhItems.filter((it) =>
        entry.listId === null ? !it.list_id : it.list_id === entry.listId
      )
      const googleTasks = await fetchGoogleTasksInList(
        accessToken,
        targetGoogleListId,
        includeCompletedDays !== 0
      )

      const plan = planGoogleTasksSync({
        slhTasks: slhForList,
        googleTasks,
        direction,
        firstSyncCompleted,
        confirmDeletes,
        includeCompletedDays,
      })

      conflicts += plan.conflicts

      if (plan.needsDeleteConfirmation) {
        for (const d of plan.toDeleteInGoogle) pendingDeletes.push({ side: "google", title: d.title })
        for (const d of plan.toDeleteInSlh) pendingDeletes.push({ side: "slh", title: d.title })
        continue
      }

      // 1. Create in Google
      for (const st of plan.toCreateInGoogle) {
        const created = await createGoogleTask(accessToken, targetGoogleListId, {
          title: st.title,
          notes: st.notes || undefined,
          due: toGoogleTasksDue(st.due_date),
          status: st.status === "completed" ? "completed" : "needsAction",
        })
        // Sync subtasks as Google child tasks using parent field
        if (Array.isArray(st.subtasks) && st.subtasks.length > 0) {
          for (const sub of st.subtasks) {
            if (!sub?.title?.trim()) continue
            await createGoogleTask(
              accessToken,
              targetGoogleListId,
              {
                title: sub.title.trim(),
                status: sub.done ? "completed" : "needsAction",
              },
              created.id
            ).catch(() => {})
          }
        }
        await supabase
          .from("todo_items")
          .update({
            google_task_id: created.id,
            google_task_list_id: targetGoogleListId,
            google_synced_at: created.updated || syncTimestamp,
          })
          .eq("user_id", userId)
          .eq("id", st.id)
        added += 1
      }

      // 2. Update in Google
      for (const { slh, googleId } of plan.toUpdateInGoogle) {
        const confirmed = await updateGoogleTask(accessToken, targetGoogleListId, googleId, {
          title: slh.title,
          notes: slh.notes || undefined,
          due: toGoogleTasksDue(slh.due_date) || null,
          status: slh.status === "completed" ? "completed" : "needsAction",
        })
        await supabase
          .from("todo_items")
          .update({
            google_task_list_id: targetGoogleListId,
            google_synced_at: confirmed.updated || syncTimestamp,
          })
          .eq("user_id", userId)
          .eq("id", slh.id)
        updated += 1
      }

      // 3. Delete in Google
      for (const d of plan.toDeleteInGoogle) {
        await deleteGoogleTask(accessToken, targetGoogleListId, d.googleId)
        deleted += 1
      }

      // 4. Create in SLH
      for (const gt of plan.toCreateInSlh) {
        const { due_date } = mergeGoogleDuePreservingSlhTime(gt.due, null, null)
        // Collect child subtasks from Google (parent === gt.id)
        const childSubs = googleTasks
          .filter((c: any) => c.parent === gt.id && !c.deleted && String(c.title || "").trim())
          .map((c: any) => ({
            id: String(c.id),
            title: String(c.title).trim(),
            done: c.status === "completed",
          }))
        const { error: insErr } = await supabase.from("todo_items").insert({
          user_id: userId,
          list_id: entry.listId,
          title: String(gt.title).trim(),
          notes: gt.notes || null,
          status: gt.status === "completed" ? "completed" : "open",
          completed_at: gt.status === "completed" ? gt.updated || syncTimestamp : null,
          priority: "none",
          due_date,
          due_time: null,
          subtasks: childSubs,
          google_task_id: gt.id,
          google_task_list_id: targetGoogleListId,
          google_synced_at: gt.updated || syncTimestamp,
          updated_at: gt.updated || syncTimestamp,
        })
        if (!insErr) added += 1
      }

      // 5. Update in SLH (preserving SLH due_time when Google due date is same day!)
      for (const { slh, google } of plan.toUpdateInSlh) {
        const { due_date, due_time } = mergeGoogleDuePreservingSlhTime(
          google.due,
          slh.due_date,
          slh.due_time
        )
        const { error: updErr } = await supabase
          .from("todo_items")
          .update({
            title: String(google.title || slh.title).trim(),
            notes: google.notes !== undefined ? google.notes : slh.notes,
            status: google.status === "completed" ? "completed" : "open",
            completed_at: google.status === "completed" ? google.updated || syncTimestamp : null,
            due_date,
            due_time,
            google_task_list_id: targetGoogleListId,
            google_synced_at: google.updated || syncTimestamp,
            updated_at: google.updated || syncTimestamp,
          })
          .eq("user_id", userId)
          .eq("id", slh.id)
        if (!updErr) updated += 1
      }

      // 6. Delete in SLH (soft delete to 30-day Trash)
      for (const d of plan.toDeleteInSlh) {
        const { error: delErr } = await supabase
          .from("todo_items")
          .update({ deleted_at: syncTimestamp, updated_at: syncTimestamp })
          .eq("user_id", userId)
          .eq("id", d.slhId)
        if (!delErr) deleted += 1
      }
    }

    if (pendingDeletes.length > 0) {
      return NextResponse.json({
        success: false,
        needsDeleteConfirmation: true,
        pendingDeletes,
        summary: { added, updated, deleted, conflicts },
        listMappings: resolvedMappings,
      })
    }

    return NextResponse.json({
      success: true,
      syncedAt: syncTimestamp,
      summary: { added, updated, deleted, conflicts },
      listMappings: resolvedMappings,
      googleLists,
    })
  } catch (error: any) {
    const expired = error?.code === "TOKEN_EXPIRED" || error?.code === "NOT_CONNECTED"
    return NextResponse.json(
      {
        success: false,
        expired,
        error: error?.message || "Google Tasks sync failed.",
      },
      { status: expired ? 401 : error?.status || 500 }
    )
  }
}
