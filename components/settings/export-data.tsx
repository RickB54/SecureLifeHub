"use client"

import { useState, useMemo, useRef, useEffect } from "react"
import {
  Download,
  Upload,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  X,
  CheckCircle2,
} from "lucide-react"
import { saveAs } from "file-saver"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { DASHBOARD_APP_CONFIG, type DashboardAppConfigItem } from "@/lib/dashboard-settings"
import {
  buildPerAppBackup,
  encryptBackupJson,
  decryptBackupJson,
  normalizeBackupAppsForRestore,
  restoreSelectedApps,
  type SlhMultiAppBackupV2,
  type EncryptedBackupEnvelope,
} from "@/lib/app-backup-engine"
import { getRecordsForItem } from "@/lib/export-utils"
import { getUserLocalItem } from "@/lib/user-storage"
import { ModuleIcon } from "@/components/module-icon"
import { checkIsSlhAdmin, fetchFullSlhAppMapForExport } from "@/lib/slh-app-map-api"
import { exportAppMapAsJson } from "@/lib/slh-app-map"

interface ExportDataProps {
  records: any[]
  theme: string
  bulkAddItems?: (items: any[]) => Promise<any>
  deleteItem?: (id: string) => Promise<any>
}

export default function ExportData({ records, theme, bulkAddItems, deleteItem }: ExportDataProps) {
  const { user, isAdmin, getAppAccess } = useAuth()
  const userId = user?.id

  // Show the exact 12 Core Apps + 8 Quick Tools matching Dashboard (filtered by user access, covering merged children)
  const accessibleApps = useMemo<DashboardAppConfigItem[]>(() => {
    return DASHBOARD_APP_CONFIG.filter((app) => {
      if (isAdmin) return true
      if (getAppAccess(app.id) !== "none") return true
      return app.mergedChildren.some((cid) => getAppAccess(cid) !== "none")
    })
  }, [isAdmin, getAppAccess])

  const coreApps = useMemo(() => accessibleApps.filter((a) => a.group === "Core Apps"), [accessibleApps])
  const quickTools = useMemo(() => accessibleApps.filter((a) => a.group === "Quick Tools"), [accessibleApps])
  const allAccessibleIds = useMemo<string[]>(() => accessibleApps.map((a) => a.id), [accessibleApps])

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [initializedSelection, setInitializedSelection] = useState(false)
  const [isExpanded, setIsExpanded] = useState(true)
  const [busyExport, setBusyExport] = useState(false)

  // Options
  const [includeImages, setIncludeImages] = useState(false)
  const [includeSSPaperwork, setIncludeSSPaperwork] = useState(false)
  const [includeSSSensitive, setIncludeSSSensitive] = useState(false)
  const [includeSlhAppMap, setIncludeSlhAppMap] = useState(false)
  const [isSlhMapAdmin, setIsSlhMapAdmin] = useState(false)
  const [encryptFile, setEncryptFile] = useState(false)

  useEffect(() => {
    let active = true
    if (!userId) {
      setIsSlhMapAdmin(false)
      return
    }
    void checkIsSlhAdmin(userId).then((ok) => {
      if (active) setIsSlhMapAdmin(ok)
    })
    return () => {
      active = false
    }
  }, [userId])
  const [encryptPassword, setEncryptPassword] = useState("")
  const [showEncryptPass, setShowEncryptPass] = useState(false)

  // Selective Per-App Restore state
  const restoreInputRef = useRef<HTMLInputElement>(null)
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedBackupEnvelope | null>(null)
  const [decryptPassword, setDecryptPassword] = useState("")
  const [parsedBackup, setParsedBackup] = useState<SlhMultiAppBackupV2 | null>(null)
  const [restoreAppIds, setRestoreAppIds] = useState<string[]>([])
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge")
  const [busyRestore, setBusyRestore] = useState(false)

  // Default all accessible apps checked once on first load
  if (!initializedSelection && allAccessibleIds.length > 0) {
    setInitializedSelection(true)
    setSelectedIds(allAccessibleIds)
  }

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const toggleApp = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const getQuickSubtitle = (app: DashboardAppConfigItem): string => {
    if (!userId) return ""
    const appId = app.id
    const mergedSuffix =
      app.mergedChildrenLabels.length > 0 ? ` (incl. ${app.mergedChildrenLabels.join(", ")})` : ""

    if (appId === "type-app-dev-journal") {
      try {
        const p = JSON.parse(getUserLocalItem(userId, "projects") || "[]")
        const t = JSON.parse(getUserLocalItem(userId, "todos") || "[]")
        return `${Array.isArray(p) ? p.length : 0} projects, ${Array.isArray(t) ? t.length : 0} todos (local)`
      } catch {
        return "Local + cloud journal"
      }
    }
    if (appId === "type-ag-tracker") {
      try {
        const d = JSON.parse(getUserLocalItem(userId, "slh-ag-account-tracker-v1") || "null")
        const rows = Array.isArray(d?.trackers?.[0]?.rows) ? d.trackers[0].rows.length : 0
        return `${rows} accounts (local)`
      } catch {
        return "Local tracker data"
      }
    }
    if (appId === "secure-database" || appId === "type-gdft" || appId === "contacts" || appId === "todo") {
      return "Loaded on demand"
    }
    if (appId === "type-sticky-notes") {
      const snCount = getRecordsForItem(appId, records).length
      return snCount > 0 ? `Loaded on demand + ${snCount} Secure Notes` : "Loaded on demand (incl. Secure Notes)"
    }
    if (appId === "calendar") return "Calendar settings (OAuth tokens excluded)"
    if (appId === "type-social-security") {
      const cnt = records.filter(
        (r) => r?.type === "social-security" || r?.category === "Social Security" || Boolean(r?.item_metadata?.ssKind)
      ).length
      return `${cnt} records (+ paperwork on demand)`
    }
    if (appId === "type-health-records") {
      const cnt = getRecordsForItem(appId, records).length
      return `${cnt} record${cnt === 1 ? "" : "s"} (+ Visit Hub on demand)`
    }
    const cnt = getRecordsForItem(appId, records).length
    return `${cnt} record${cnt === 1 ? "" : "s"}${mergedSuffix}`
  }

  const handleDownloadSelected = async () => {
    if (!userId) {
      toast.error("Sign in to back up your data.")
      return
    }
    if (selectedIds.length === 0) {
      toast.error("Select at least one app to back up.")
      return
    }
    if (encryptFile && encryptPassword.length < 6) {
      toast.error("Enter an encryption password of at least 6 characters.")
      return
    }

    setBusyExport(true)
    try {
      const bundle = await buildPerAppBackup({
        userId,
        selectedAppIds: selectedIds,
        vaultRecords: records,
        includeImages,
        includeSSPaperwork,
        includeSSSensitive,
      })

      const plainJson = JSON.stringify(bundle, null, 2)
      const finalPayload = encryptFile
        ? JSON.stringify(await encryptBackupJson(plainJson, encryptPassword), null, 2)
        : plainJson

      const dateStamp = new Date().toISOString().slice(0, 10)
      const suffix = encryptFile ? "_Encrypted" : ""
      const blob = new Blob([finalPayload], { type: "application/json" })
      saveAs(blob, `SecureLifeHub_AppsBackup${suffix}_${dateStamp}.json`)

      if (isSlhMapAdmin && includeSlhAppMap) {
        const mapRes = await fetchFullSlhAppMapForExport(userId)
        if (mapRes.ok) {
          const mapJson = exportAppMapAsJson(mapRes.records, mapRes.logsByRecordId)
          saveAs(new Blob([mapJson], { type: "application/json" }), `slh-app-map-${dateStamp}.json`)
        }
      }

      const summaryParts = Object.values(bundle.apps)
        .slice(0, 3)
        .map((a) => `${a.label}: ${a.summary}`)
      toast.success(
        `Backed up ${bundle.appCount} app${bundle.appCount === 1 ? "" : "s"}${encryptFile ? " (encrypted)" : ""}. ${summaryParts.join(" • ")}`
      )
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate backup.")
    } finally {
      setBusyExport(false)
    }
  }

  const handlePickRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const json = JSON.parse(String(ev.target?.result || ""))
        if (json?.slh_encrypted_backup === true) {
          setPendingEncrypted(json as EncryptedBackupEnvelope)
          setDecryptPassword("")
          setParsedBackup(null)
          return
        }
        if (json?.format === "slh-multi-app-backup-v2" && json?.apps) {
          openParsedBackup(json as SlhMultiAppBackupV2)
          return
        }
        toast.error("This file is not a SecureLifeHub multi-app backup. Use 'Restore Data' above for legacy vault snapshots.")
      } catch {
        toast.error("Invalid JSON backup file.")
      }
    }
    reader.readAsText(file)
  }

  const openParsedBackup = (rawBackup: SlhMultiAppBackupV2) => {
    const backup = normalizeBackupAppsForRestore(rawBackup)
    const allowedSet = new Set(allAccessibleIds)
    const availableIds = Object.keys(backup.apps).filter((id) => allowedSet.has(id))
    setParsedBackup(backup)
    setRestoreAppIds(availableIds)
    setRestoreMode("merge")
    setPendingEncrypted(null)
    setDecryptPassword("")
  }

  const handleDecryptRestoreFile = async () => {
    if (!pendingEncrypted || !decryptPassword) return
    try {
      const decrypted = await decryptBackupJson(pendingEncrypted, decryptPassword)
      if (decrypted?.format !== "slh-multi-app-backup-v2" || !decrypted?.apps) {
        throw new Error("Decrypted file is not a valid multi-app backup.")
      }
      openParsedBackup(decrypted as SlhMultiAppBackupV2)
      toast.success("Backup decrypted. Review the apps below before restoring.")
    } catch (err: any) {
      toast.error(err?.message || "Could not decrypt backup file.")
    }
  }

  const handleConfirmRestore = async () => {
    if (!userId || !parsedBackup || restoreAppIds.length === 0) return
    const modeLabel =
      restoreMode === "replace"
        ? "REPLACE your current data for the selected apps"
        : "MERGE into your current data for the selected apps"
    const ok = window.confirm(
      `Restore ${restoreAppIds.length} selected app(s)?\n\nMode: ${modeLabel}.\nA safety copy of your current local data will be saved first.\n\nProceed?`
    )
    if (!ok) return

    setBusyRestore(true)
    try {
      const res = await restoreSelectedApps({
        userId,
        backup: parsedBackup,
        selectedAppIds: restoreAppIds,
        mode: restoreMode,
        bulkAddItems,
        deleteItem,
        currentVaultRecords: records,
      })
      toast.success(`Restored ${res.restoredApps.length} app(s) (${res.totalItems} items). Reloading...`)
      setParsedBackup(null)
      setRestoreAppIds([])
      setTimeout(() => window.location.reload(), 1200)
    } catch (err: any) {
      toast.error(err?.message || "Restore failed.")
    } finally {
      setBusyRestore(false)
    }
  }

  const renderAppRow = (app: (typeof accessibleApps)[number]) => {
    const checked = selectedSet.has(app.id)
    return (
      <label
        key={app.id}
        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer select-none ${
          theme === "light"
            ? "bg-white border-gray-200 hover:border-blue-300"
            : "bg-white/[0.03] border-white/5 hover:border-white/15"
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleApp(app.id)}
          className="rounded accent-pink-500 cursor-pointer shrink-0"
        />
        <ModuleIcon id={app.id} size={18} dimmed={!checked} />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold break-words">{app.label}</div>
          <div className="text-[10px] text-gray-400">{getQuickSubtitle(app)}</div>
        </div>
      </label>
    )
  }

  return (
    <div className={`space-y-4 ${theme === "light" ? "text-gray-800" : "text-gray-100"}`}>
      {/* Header */}
      <div
        className={`flex items-center gap-3 cursor-pointer p-3 rounded-2xl transition-all ${
          theme === "light" ? "hover:bg-gray-100 bg-orange-50" : "hover:bg-white/5 bg-white/5"
        }`}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div
          className={`p-3 rounded-2xl ${
            theme === "light" ? "bg-orange-500 text-white shadow-lg shadow-orange-200" : "bg-orange-500/20 text-orange-400"
          }`}
        >
          <Download className="h-5 w-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-black uppercase tracking-tighter">Individual-App Backup &amp; Restore</h2>
          <p className={`text-[11px] font-medium leading-tight ${theme === "light" ? "text-gray-500" : "text-gray-400"}`}>
            {selectedIds.length} of {allAccessibleIds.length} accessible apps selected &bull; Matches Dashboard apps (merged sub-apps included) &bull; OAuth tokens excluded.
          </p>
        </div>
        <div className={`p-2 rounded-full ${theme === "light" ? "bg-gray-200" : "bg-white/10"}`}>
          {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </div>

      {/* Sensitive Data Warning */}
      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
        <span>
          <strong>Sensitive data warning:</strong> Backup files contain your personal records. Store them safely or enable password encryption below. OAuth tokens and API keys are never included.
        </span>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={busyExport || selectedIds.length === 0}
          onClick={handleDownloadSelected}
          className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          {busyExport ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {busyExport ? "Building backup..." : `Download Selected (${selectedIds.length})`}
        </button>

        <button
          type="button"
          onClick={() => restoreInputRef.current?.click()}
          className="py-3 px-3.5 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5" /> Restore Selected Apps
        </button>
        <input ref={restoreInputRef} type="file" accept=".json" className="hidden" onChange={handlePickRestoreFile} />

        <button
          type="button"
          onClick={() => setSelectedIds(allAccessibleIds)}
          className="py-3 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold uppercase tracking-wider text-gray-300 cursor-pointer"
        >
          Select all
        </button>
        <button
          type="button"
          onClick={() => setSelectedIds([])}
          className="py-3 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold uppercase tracking-wider text-gray-300 cursor-pointer"
        >
          Clear
        </button>
      </div>

      {/* Encryption & Optional Include Toggles */}
      <div className="p-3 rounded-xl bg-black/25 border border-white/10 space-y-2.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-bold text-emerald-300">
            <input
              type="checkbox"
              checked={encryptFile}
              onChange={(e) => setEncryptFile(e.target.checked)}
              className="rounded accent-emerald-500 cursor-pointer"
            />
            <Lock className="h-3.5 w-3.5" />
            <span>Password-protect (encrypt) backup file</span>
          </label>

          {isSlhMapAdmin && (
            <label
              className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-violet-300"
              title="Admin only: downloads a separate slh-app-map JSON alongside your backup"
            >
              <input
                type="checkbox"
                checked={includeSlhAppMap}
                onChange={(e) => setIncludeSlhAppMap(e.target.checked)}
                className="rounded accent-violet-500 cursor-pointer"
              />
              <span>Include SLH App Map</span>
            </label>
          )}

          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-amber-300">
            <input
              type="checkbox"
              checked={includeImages}
              onChange={(e) => setIncludeImages(e.target.checked)}
              className="rounded accent-amber-500 cursor-pointer"
            />
            <span>Include images/attachments (larger file size)</span>
          </label>
        </div>

        {encryptFile && (
          <div className="flex items-center gap-2 max-w-sm">
            <div className="relative flex-1">
              <input
                type={showEncryptPass ? "text" : "password"}
                value={encryptPassword}
                onChange={(e) => setEncryptPassword(e.target.value)}
                placeholder="Backup encryption password (min 6 chars)"
                className="w-full px-3 py-1.5 pr-8 rounded-lg bg-black/50 border border-emerald-500/40 text-white text-xs"
              />
              <button
                type="button"
                onClick={() => setShowEncryptPass((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
              >
                {showEncryptPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-white/5 text-gray-300">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSSPaperwork}
              onChange={(e) => setIncludeSSPaperwork(e.target.checked)}
              className="rounded accent-pink-500 cursor-pointer"
            />
            <span>Include Social Security Paperwork metadata</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSSSensitive}
              onChange={(e) => setIncludeSSSensitive(e.target.checked)}
              className="rounded accent-pink-500 cursor-pointer"
            />
            <span>Include sensitive SS reference/ID numbers</span>
          </label>
        </div>
      </div>

      {/* Encrypted Backup Unlock Prompt */}
      {pendingEncrypted && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-bold text-emerald-300 flex items-center gap-1.5">
              <Lock className="h-4 w-4" /> Encrypted Backup File — Enter Password
            </div>
            <button type="button" onClick={() => setPendingEncrypted(null)} className="text-gray-400 hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={decryptPassword}
              onChange={(e) => setDecryptPassword(e.target.value)}
              placeholder="Enter backup password"
              className="flex-1 px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white"
            />
            <button
              type="button"
              onClick={handleDecryptRestoreFile}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              Unlock
            </button>
          </div>
        </div>
      )}

      {/* Selective Per-App Restore Preview & Confirmation Panel */}
      {parsedBackup && (
        <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/40 space-y-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-black text-indigo-200 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-indigo-400" /> Backup File Loaded — Choose Apps to Restore
              </div>
              <div className="text-[11px] text-gray-300 mt-0.5">
                Exported: {new Date(parsedBackup.exportedAt).toLocaleString()} &bull; {Object.keys(parsedBackup.apps).length} app(s) in file
              </div>
            </div>
            <button type="button" onClick={() => setParsedBackup(null)} className="text-gray-400 hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {Object.values(parsedBackup.apps)
              .filter((a) => allAccessibleIds.includes(a.appId))
              .map((a) => {
                const checked = restoreAppIds.includes(a.appId)
                return (
                  <label
                    key={a.appId}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-black/30 border border-white/10 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setRestoreAppIds((prev) =>
                            prev.includes(a.appId) ? prev.filter((x) => x !== a.appId) : [...prev, a.appId]
                          )
                        }
                        className="rounded accent-indigo-500 cursor-pointer"
                      />
                      <span className="font-bold text-white">{a.label}</span>
                    </div>
                    <span className="text-[11px] text-indigo-200">{a.summary}</span>
                  </label>
                )
              })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="flex items-center gap-3 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="slh-restore-mode"
                  checked={restoreMode === "merge"}
                  onChange={() => setRestoreMode("merge")}
                  className="accent-indigo-500"
                />
                <span><strong>Merge</strong> (keep existing + add backup)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-200">
                <input
                  type="radio"
                  name="slh-restore-mode"
                  checked={restoreMode === "replace"}
                  onChange={() => setRestoreMode("replace")}
                  className="accent-amber-500"
                />
                <span><strong>Replace</strong> (selected apps only)</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busyRestore || restoreAppIds.length === 0}
              onClick={handleConfirmRestore}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
            >
              {busyRestore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {busyRestore ? "Restoring..." : `Restore ${restoreAppIds.length} App(s)`}
            </button>
          </div>
        </div>
      )}

      {/* Checklist of All Accessible Apps (Exact Dashboard 12 Core Apps & 8 Quick Tools) */}
      {isExpanded && (
        <div className="space-y-4 pt-1 max-h-[460px] overflow-y-auto pr-1 custom-scrollbar">
          {coreApps.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-widest text-blue-300 border-b border-white/10 pb-1.5">
                Core Apps ({coreApps.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {coreApps.map(renderAppRow)}
              </div>
            </div>
          )}

          {quickTools.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300 border-b border-white/10 pb-1.5">
                Quick Tools ({quickTools.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {quickTools.map(renderAppRow)}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 text-[10px] text-emerald-400/90 px-1">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Per-user isolated: backs up and restores only your own signed-in account&apos;s data.</span>
          </div>
        </div>
      )}
    </div>
  )
}
