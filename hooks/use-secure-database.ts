"use client"

import { useState, useEffect, useCallback } from "react"
import type { Database, DbRecord as Record } from "@/types/secure-database"
import { defaultTemplates } from "@/components/secure-database/templates"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/components/auth-provider"
import { getActiveLocalItem, setActiveLocalItem, removeActiveLocalItem } from "@/lib/user-storage"
import { toast } from "sonner"

// Session-level staleness cache (10-minute TTL), strictly keyed by userId
const CACHE_TTL_MS = 10 * 60 * 1000
let cachedUserId: string | null = null
let cachedDatabases: Database[] | null = null
let cachedReports: { [dbTitle: string]: any[] } | null = null
let lastDatabaseFetchTime = 0
const dbRecordCountCache = new Map<string, number>()
const inFlightSeedByUser = new Map<string, Promise<Database[]>>()

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DB_DEFAULTS_SEEDED_KEY = "slh_db_defaults_seeded"
const SECURE_DB_COLS = "id,user_id,title,fields,color,display_settings,todo_settings,order_index,created_at,updated_at"
const DB_RECORD_COLS = "id,user_id,database_id,values,images,is_favorite,is_archived,created_at,updated_at"

export const DATABASE_COUNT_CHANGED_EVENT = "slh:database-count-changed"

export function notifyDatabaseCountChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DATABASE_COUNT_CHANGED_EVENT))
  }
}

/**
 * Count-only HEAD query for user-created database records (zero row egress, cached per session).
 */
export async function getDatabaseRecordCount(userId: string, force = false): Promise<number> {
  if (!userId) return 0
  if (!force && dbRecordCountCache.has(userId)) {
    return dbRecordCountCache.get(userId)!
  }
  const { count, error } = await supabase
    .from("database_records")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
  if (error) return dbRecordCountCache.get(userId) ?? 0
  const n = count ?? 0
  dbRecordCountCache.set(userId, n)
  return n
}

export function resetSecureDatabaseCache() {
  cachedUserId = null
  cachedDatabases = null
  cachedReports = null
  lastDatabaseFetchTime = 0
  dbRecordCountCache.clear()
}

if (typeof window !== "undefined") {
  window.addEventListener("slh-user-changed", () => {
    resetSecureDatabaseCache()
  })
}

export function useSecureDatabase() {
  const { user } = useAuth()
  const hasMatchingCache = Boolean(user?.id && cachedUserId === user.id && cachedDatabases)
  const [databases, setDatabases] = useState<Database[]>(() => (hasMatchingCache && cachedDatabases ? cachedDatabases : []))
  const [initialized, setInitialized] = useState(() => hasMatchingCache)
  const [loading, setLoading] = useState(() => !hasMatchingCache)
  const [savedReports, setSavedReports] = useState<{ [dbTitle: string]: any[] }>(() => (hasMatchingCache && cachedReports ? cachedReports : {}))

  const fetchData = useCallback(async (force: boolean = false) => {
    if (!user) {
      resetSecureDatabaseCache()
      setDatabases([])
      setSavedReports({})
      setLoading(false)
      setInitialized(true)
      return
    }

    if (cachedUserId && cachedUserId !== user.id) {
      resetSecureDatabaseCache()
    }

    // Session cache check: if within 10-minute TTL for the SAME user, use cached data
    if (!force && cachedDatabases && cachedUserId === user.id && (Date.now() - lastDatabaseFetchTime) < CACHE_TTL_MS) {
      setDatabases(cachedDatabases)
      if (cachedReports) setSavedReports(cachedReports)
      setLoading(false)
      setInitialized(true)
      return
    }

    setLoading(true)
    try {
      // 1. Try to fetch from Supabase (explicit columns, no select *)
      const { data: dbData, error: dbError } = await supabase
        .from("secure_databases")
        .select(SECURE_DB_COLS)
        .eq("user_id", user.id)
        .order("order_index", { ascending: true })

      if (dbError) {
        if (dbError.code === "42P01") { 
             console.warn("secure_databases table not found in Supabase. Falling back to migration/defaults.")
             // Proceed to migration check below
        } else {
            throw dbError
        }
      }

      let finalDbs: Database[] = []
      // 2. Per-user migration if Supabase is empty; new users start with zero databases (templates are optional)
      if (!dbData || dbData.length === 0) {
          const stored = typeof window !== 'undefined' ? getActiveLocalItem("slh_custom_databases") : null
          let localDbs: Database[] = []
          if (stored) {
              try { localDbs = JSON.parse(stored) } catch(e) { console.error("Parse error:", e)}
          }

          if (localDbs.length > 0) {
              const migratedDatabases: Database[] = []
              
              for (const [idx, db] of localDbs.entries()) {
                  let orderIndex = idx + 1
                  if (db.title?.toLowerCase().includes("journal")) orderIndex = 0

                  const { data: newDb, error: dbErr } = await supabase
                      .from("secure_databases")
                      .insert({
                          user_id: user.id,
                          title: db.title,
                          fields: db.fields,
                          color: db.color,
                          display_settings: db.displaySettings,
                          todo_settings: db.todoSettings,
                          order_index: orderIndex
                      })
                      .select().single()

                  if (!dbErr && newDb) {
                      if (db.records && db.records.length > 0) {
                          const recordPayloads = db.records.map(r => ({
                              user_id: user.id,
                              database_id: newDb.id,
                              values: r.values,
                              images: r.images || [],
                              is_favorite: r.isFavorite || false,
                              is_archived: r.isArchived || false,
                              created_at: r.created || new Date().toISOString()
                          }))
                          
                          await supabase.from("database_records").insert(recordPayloads)
                      }
                      migratedDatabases.push({ ...newDb, records: db.records || [] })
                  }
              }
              
              finalDbs = migratedDatabases.sort((a,b) => (a.orderIndex || 0) - (b.orderIndex || 0))
              setDatabases(finalDbs)
              removeActiveLocalItem("slh_custom_databases")
              setActiveLocalItem(DB_DEFAULTS_SEEDED_KEY, "1")
              supabase.auth.updateUser({ data: { [DB_DEFAULTS_SEEDED_KEY]: true } }).catch(() => {})
          } else {
              // Seed the 16 built-in default templates ONCE for brand-new users (0 records),
              // guarded across devices by user_metadata + an in-flight lock to prevent duplicate inserts.
              const alreadySeeded =
                Boolean(user.user_metadata?.[DB_DEFAULTS_SEEDED_KEY]) ||
                (typeof window !== "undefined" && getActiveLocalItem(DB_DEFAULTS_SEEDED_KEY) === "1")

              if (!alreadySeeded) {
                let seedPromise = inFlightSeedByUser.get(user.id)
                if (!seedPromise) {
                  seedPromise = (async () => {
                    // Re-check cloud inside the single-flight lock so concurrent tabs/StrictMode never double-insert
                    const { data: recheck } = await supabase
                      .from("secure_databases")
                      .select(SECURE_DB_COLS)
                      .eq("user_id", user.id)
                      .order("order_index", { ascending: true })
                    if (recheck && recheck.length > 0) {
                      return recheck.map((db) => ({ ...db, records: [] })) as unknown as Database[]
                    }
                    const payload = defaultTemplates.map((tpl, idx) => ({
                      user_id: user.id,
                      title: tpl.title,
                      fields: tpl.fields,
                      color: tpl.color,
                      display_settings: (tpl as any).displaySettings ?? null,
                      todo_settings: (tpl as any).todoSettings ?? null,
                      order_index: idx,
                    }))
                    const { data: seeded, error: seedErr } = await supabase
                      .from("secure_databases")
                      .insert(payload)
                      .select(SECURE_DB_COLS)
                    if (seedErr) throw seedErr
                    setActiveLocalItem(DB_DEFAULTS_SEEDED_KEY, "1")
                    await supabase.auth.updateUser({ data: { [DB_DEFAULTS_SEEDED_KEY]: true } }).catch(() => {})
                    return (seeded || []).map((db) => ({ ...db, records: [] })) as unknown as Database[]
                  })()
                  inFlightSeedByUser.set(user.id, seedPromise)
                }
                try {
                  finalDbs = await seedPromise
                } finally {
                  inFlightSeedByUser.delete(user.id)
                }
                setDatabases(finalDbs)
              } else {
                // User already received defaults previously and intentionally deleted them — keep empty
                finalDbs = []
                setDatabases([])
              }
          }
      } else {
          // Mark defaults as already seeded on server metadata so deleting later never re-seeds on any device
          if (!user.user_metadata?.[DB_DEFAULTS_SEEDED_KEY]) {
            setActiveLocalItem(DB_DEFAULTS_SEEDED_KEY, "1")
            supabase.auth.updateUser({ data: { [DB_DEFAULTS_SEEDED_KEY]: true } }).catch(() => {})
          }
          // 3. Load from Supabase (standard path, explicit columns)
          const { data: recordData, error: recordError } = await supabase
              .from("database_records")
              .select(DB_RECORD_COLS)
              .eq("user_id", user.id)

          if (recordError && recordError.code !== "42P01") throw recordError

          const fullDatabases = dbData.map(db => ({
              ...db,
              records: (recordData || []).filter(r => r.database_id === db.id)
          })) as unknown as Database[]

          // LOAD: Deduplicate by title to ensure a clean UI matrix
          const uniqueDatabases = fullDatabases.reduce((acc: Database[], current: Database) => {
              const x = acc.find(item => item.title === current.title);
              if (!x) return acc.concat([current]);
              else return acc;
          }, [] as Database[]);
              
          finalDbs = uniqueDatabases
          setDatabases(finalDbs)
      }

      // Fetch Reports
      const { data: reportData, error: reportError } = await supabase
        .from("database_reports")
        .select("*")
        .eq("user_id", user.id)
      const groupedReports: { [key: string]: any[] } = {}
      if (!reportError && reportData) {
          reportData.forEach(r => {
              if (!groupedReports[r.database_title]) groupedReports[r.database_title] = []
              groupedReports[r.database_title].push(r)
          })
          setSavedReports(groupedReports)
      }

      // Cache session state keyed by userId
      cachedUserId = user.id
      cachedDatabases = finalDbs
      cachedReports = groupedReports
      lastDatabaseFetchTime = Date.now()

    } catch (error: any) {
      console.error("Critical Secure Engine Fault Detailed:", {
          message: error.message,
          stack: error.stack,
          details: error.details,
          code: error.code
      })
      
      const errorMsg = error.message || error.details || (typeof error === 'object' ? JSON.stringify(error) : String(error))
      toast.error(`Engine Synchronization Fault: ${errorMsg}`)
      
      // Safety: Load local as last resort if Supabase fails entirely (missing tables/keys)
      const stored = typeof window !== 'undefined' ? getActiveLocalItem("slh_custom_databases") : null
      if (stored) {
          try { setDatabases(JSON.parse(stored)) } catch(e) {}
      } else {
          setDatabases([])
      }
    } finally {
      setLoading(false)
      setInitialized(true)
    }
  }, [user])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const updateDatabase = async (updatedDb: Database) => {
    if (!user || !updatedDb.id) return
    
    try {
        const prevDb = databases.find((d) => d.id === updatedDb.id)
        const prevRecordIds = new Set((prevDb?.records || []).map((r) => r.id).filter(Boolean))
        const nextRecordIds = new Set((updatedDb.records || []).map((r) => r.id).filter(Boolean))
        const removedRecordIds = Array.from(prevRecordIds).filter((id) => !nextRecordIds.has(id))

        if (removedRecordIds.length > 0) {
          const { error: delRecErr } = await supabase
            .from("database_records")
            .delete()
            .eq("user_id", user.id)
            .eq("database_id", updatedDb.id)
            .in("id", removedRecordIds)
          if (delRecErr) throw delRecErr
        }

        const { error } = await supabase
            .from("secure_databases")
            .update({
                title: updatedDb.title,
                fields: updatedDb.fields,
                color: updatedDb.color,
                display_settings: updatedDb.displaySettings,
                todo_settings: updatedDb.todoSettings,
                order_index: updatedDb.orderIndex
            })
            .eq("user_id", user.id)
            .eq("id", updatedDb.id)

        if (error) throw error
        
        setDatabases(current => {
            const next = current.map(db => db.id === updatedDb.id ? updatedDb : db)
            cachedDatabases = next
            lastDatabaseFetchTime = Date.now()
            return next
        })
        if (removedRecordIds.length > 0) {
          dbRecordCountCache.delete(user.id)
          notifyDatabaseCountChanged()
        }
        toast.success("Synchronized: " + updatedDb.title)
    } catch (error: any) {
        toast.error("Update failed: " + error.message)
    }
  }

  const handleReorder = async (reorderedDbs: Database[]) => {
      setDatabases(reorderedDbs)
      if (!user) return

      try {
          const updates = reorderedDbs.map((db, idx) => ({
              id: db.id,
              order_index: idx
          }))

          // Supabase upsert/update for order indices
          for (const update of updates) {
              if (update.id) {
                  await supabase
                    .from("secure_databases")
                    .update({ order_index: update.order_index })
                    .eq("id", update.id)
              }
          }
      } catch (error) {
          console.error("Reorder sync failed:", error)
      }
  }

  const addDatabase = async (newDb: Database) => {
    if (!user) return
    
    try {
        const { data, error } = await supabase
            .from("secure_databases")
            .insert({
                user_id: user.id,
                title: newDb.title,
                fields: newDb.fields,
                color: newDb.color,
                order_index: databases.length
            })
            .select()
            .single()

        if (error) throw error
        
        const dbWithId = { ...data, records: [] } as Database
        setDatabases(current => [...current, dbWithId])
        toast.success("Blueprint Initialized in Cloud")
        return dbWithId
    } catch (error: any) {
        toast.error("Initialization failed: " + error.message)
    }
  }

  const addRecord = async (dbId: string, record: Partial<Record>) => {
      if (!user) return
      try {
          const { data, error } = await supabase
            .from("database_records")
            .insert({
                user_id: user.id,
                database_id: dbId,
                values: record.values,
                images: record.images || [],
                is_favorite: record.isFavorite || false,
                is_archived: record.isArchived || false,
            })
            .select()
            .single()

          if (error) throw error
          
          setDatabases(current => {
              const next = current.map(db => {
                  if (db.id === dbId) {
                      return { ...db, records: [...db.records, data as Record] }
                  }
                  return db
              })
              cachedDatabases = next
              return next
          })
          dbRecordCountCache.delete(user.id)
          notifyDatabaseCountChanged()
          return data
      } catch (error: any) {
          toast.error("Record injection failed: " + error.message)
      }
  }

  const updateRecord = async (dbId: string, recordId: string, updates: Partial<Record>) => {
      if (!user) return
      try {
          const { error } = await supabase
            .from("database_records")
            .update({
                values: updates.values,
                images: updates.images,
                is_favorite: updates.isFavorite,
                is_archived: updates.isArchived,
                updated_at: new Date().toISOString()
            })
            .eq("id", recordId)

          if (error) throw error
          
          setDatabases(current => current.map(db => {
              if (db.id === dbId) {
                  return {
                      ...db,
                      records: db.records.map(r => r.id === recordId ? { ...r, ...updates } as Record : r)
                  }
              }
              return db
          }))
      } catch (error: any) {
          toast.error("Update failed: " + error.message)
      }
  }

  const duplicateRecord = async (record: Record, dbTitle?: string) => {
    // Logic to insert into Supabase
    const db = databases.find(d => dbTitle ? d.title === dbTitle : d.records.some(r => r.id === record.id))
    if (!db || !db.id) return

    const newRecord: Partial<Record> = {
        values: { ...record.values },
        images: [...(record.images || [])],
        isFavorite: false
    }

    return await addRecord(db.id, newRecord)
  }

  const deleteDatabases = async (idsOrTitles: string[]) => {
    if (!user) {
        setDatabases(current => {
            const updated = current.filter(db => !idsOrTitles.includes(db.id || db.title) && !idsOrTitles.includes(db.title))
            setActiveLocalItem("slh_custom_databases", JSON.stringify(updated))
            return updated
        })
        toast.info("Local architectures purged")
        return true
    }

    try {
        // Resolve UUIDs properly (never misclassify long/hyphenated titles as UUIDs)
        const uuidSet = new Set<string>()
        const titleSet = new Set<string>()
        for (const token of idsOrTitles) {
          if (UUID_REGEX.test(token)) {
            uuidSet.add(token)
          } else {
            titleSet.add(token)
            const matched = databases.find((db) => db.title === token)
            if (matched?.id && UUID_REGEX.test(matched.id)) uuidSet.add(matched.id)
          }
        }

        // Also look up any matching cloud IDs by title so duplicate titles are fully removed
        if (titleSet.size > 0) {
          const { data: byTitle } = await supabase
            .from("secure_databases")
            .select("id")
            .eq("user_id", user.id)
            .in("title", Array.from(titleSet))
          for (const row of byTitle || []) {
            if (row.id) uuidSet.add(row.id)
          }
        }

        const resolvedIds = Array.from(uuidSet)
        if (resolvedIds.length > 0) {
          // Delete child records first in case FK does not cascade
          const { error: recErr } = await supabase
            .from("database_records")
            .delete()
            .eq("user_id", user.id)
            .in("database_id", resolvedIds)
          if (recErr) throw recErr

          const { error: idError } = await supabase
            .from("secure_databases")
            .delete()
            .eq("user_id", user.id)
            .in("id", resolvedIds)
          if (idError) throw idError
        }

        // Mark defaults as seeded so deleting all databases never re-seeds them
        setActiveLocalItem(DB_DEFAULTS_SEEDED_KEY, "1")
        if (!user.user_metadata?.[DB_DEFAULTS_SEEDED_KEY]) {
          supabase.auth.updateUser({ data: { [DB_DEFAULTS_SEEDED_KEY]: true } }).catch(() => {})
        }

        setDatabases(current => {
            const updated = current.filter(
              (db) =>
                !(db.id && resolvedIds.includes(db.id)) &&
                !idsOrTitles.includes(db.title) &&
                !idsOrTitles.includes(db.id || db.title)
            )
            cachedDatabases = updated
            lastDatabaseFetchTime = Date.now()
            return updated
        })

        dbRecordCountCache.delete(user.id)
        notifyDatabaseCountChanged()
        toast.success("Database deleted")
        return true
    } catch (error: any) {
        console.error("Purge Error:", error)
        toast.error("Delete failed: " + error.message)
        return false
    }
  }

  const saveReport = async (dbTitle: string, report: any) => {
    if (!user) return
    try {
        const { error } = await supabase
            .from("database_reports")
            .upsert({
                user_id: user.id,
                database_title: dbTitle,
                ...report
            })

        if (error) throw error
        fetchData() // Refresh
    } catch (error) {
        console.error("Report save failed:", error)
    }
  }

  const getReportsForDatabase = (dbTitle: string) => {
    return savedReports[dbTitle] || []
  }

  const deleteReport = async (dbTitle: string, reportId: string) => {
    try {
        await supabase.from("database_reports").delete().eq("id", reportId)
        fetchData()
    } catch (error) {
        console.error("Report delete failed:", error)
    }
  }

  const synchronizeBlueprints = async () => {
    if (!user) return
    const toastId = toast.loading("Verifying architectural integrity...")
    
    try {
        // Check cloud directly to avoid state race conditions
        const { data: cloudDbs } = await supabase
            .from("secure_databases")
            .select("title")
            .eq("user_id", user.id)
            
        const cloudTitles = (cloudDbs || []).map(d => d.title.trim().toLowerCase())
        
        const missingTemplates = defaultTemplates.filter(
            (template) => !cloudTitles.includes(template.title.trim().toLowerCase())
        )
        
        if (missingTemplates.length === 0) {
            toast.dismiss(toastId)
            toast.info("Security vault blueprints are already synchronized", { id: "sync-info" })
            return
        }

        toast.loading(`Restoring ${missingTemplates.length} architectures...`, { id: toastId })

    const payload = missingTemplates.map((db, idx) => {
        // Remove 'records' from the database payload as it belongs to a separate table
        const { records: _, ...dbSchema } = db;
        return {
            ...dbSchema,
            user_id: user?.id,
            order_index: databases.length + idx
        }
    })

    const { data: insertedDbs, error: dbError } = await supabase.from("secure_databases").insert(payload).select()
    
    if (dbError) {
        toast.dismiss(toastId)
        console.error("Architectural Insert Error:", dbError)
        toast.error("Cloud synchronization engine failed to initialize schemas")
        return
    }

    if (insertedDbs) {
        // Never seed sample/test records into default templates — keep all defaults empty
        await fetchData(true)
        toast.dismiss(toastId)
        toast.success(`Restored ${insertedDbs.length} empty default template(s)`)
    }
  } catch (err) {
      toast.dismiss(toastId)
      toast.error("Deep sync engine malfunction")
  }
}

  const recoverDatabases = async (databasesToRecover: Database[]) => {
    if (!user) {
        setDatabases(databasesToRecover)
        localStorage.setItem("slh_custom_databases", JSON.stringify(databasesToRecover))
        return true
    }
    
    try {
        setLoading(true)
        for (const db of databasesToRecover) {
             const { data: existing } = await supabase
                .from("secure_databases")
                .select("id")
                .eq("user_id", user.id)
                .eq("title", db.title)
                .maybeSingle()
             
             if (!existing) {
                 await addDatabase(db)
             }
        }
        await fetchData()
        return true
    } catch (e) {
        console.error("Recovery Fault:", e)
        return false
    } finally {
        setLoading(false)
    }
  }

  const resetToFactory = async () => {
    // Logic to clear and reset to defaults
    const { error } = await supabase.from("secure_databases").delete().eq("user_id", user?.id)
    if (!error) fetchData()
  }

  return {
    databases,
    updateDatabase,
    addDatabase,
    addRecord,
    updateRecord,
    duplicateRecord,
    deleteDatabases,
    recoverDatabases,
    resetToFactory,
    synchronizeBlueprints,
    initialized,
    loading,
    handleReorder,
    saveReport,
    getReportsForDatabase,
    deleteReport,
  }
}
