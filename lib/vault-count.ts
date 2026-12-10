/**
 * Single source of truth for which vault_items rows count as Vault login records
 * and as active ("All records") items in both the Vault app and the Dashboard Vault tile.
 *
 * Uses only already-loaded records (zero extra Supabase queries).
 */

const EXCLUDED_MED_NAMES = ["Hydroxyzine", "Prednisone", "Loratadine", "Famotidine"]

export function isVaultLoginRecord(r: any): boolean {
  if (!r) return false
  if (r.type !== "password" && r.type !== "login") return false

  const cat = typeof r.category === "string" ? r.category.toLowerCase() : ""
  const title = typeof r.title === "string" ? r.title : ""
  const isSpecificMed = EXCLUDED_MED_NAMES.some((name) => title.includes(name))
  const isMed =
    cat === "medications" ||
    cat === "health records" ||
    r.type === "medication" ||
    r.item_metadata?.notes === "Imported Prescription" ||
    isSpecificMed

  return !isMed
}

export function isArchivedVaultRecord(r: any): boolean {
  return Boolean(r?.is_archived || r?.isArchived)
}

export function isActiveVaultRecord(r: any): boolean {
  return isVaultLoginRecord(r) && !isArchivedVaultRecord(r)
}

export function countActiveVaultRecords(records: any[] | null | undefined): number {
  if (!Array.isArray(records)) return 0
  let count = 0
  for (const r of records) {
    if (isActiveVaultRecord(r)) count++
  }
  return count
}

export function countArchivedVaultRecords(records: any[] | null | undefined): number {
  if (!Array.isArray(records)) return 0
  let count = 0
  for (const r of records) {
    if (isVaultLoginRecord(r) && isArchivedVaultRecord(r)) count++
  }
  return count
}
