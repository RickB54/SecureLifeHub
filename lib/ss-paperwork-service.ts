"use client"

import jsPDF from "jspdf"
import { supabase } from "@/lib/supabase"

export const SS_PAPERWORK_BUCKET = "ss-paperwork"
export const MAX_PDF_BYTES = 10 * 1024 * 1024 // 10 MB
export const TARGET_IMAGE_BYTES = 600 * 1024 // 600 KB target
export const MAX_IMAGE_DIM = 2000

export const SS_DOC_TYPE_DEFAULTS = [
  "SSA benefit award letter",
  "COLA notice",
  "Benefit verification letter",
  "Medicare card / Welcome packet",
  "CMS-1763 (end Part B)",
  "CMS-40B (enroll in Part B)",
  "CMS-L564 (employer information)",
  "Employer coverage statement",
  "Proof of mailing / fax confirmation",
  "SSA call or visit confirmation",
  "Part A-only card",
  "Earnings statement",
  "SSA-1099",
  "Appeal / reconsideration",
  "Overpayment notice",
  "Address or direct deposit change",
  "Other",
]

export const SS_RELATED_TO_DEFAULTS = [
  "Retirement benefits",
  "Medicare",
  "Part B refusal",
  "COLA",
  "Taxes (SSA-1099)",
  "Appeal",
  "Overpayment",
  "Earnings",
  "Other",
]

export const SS_ISSUER_DEFAULTS = ["SSA", "CMS / Medicare", "Employer", "Other"]

export const SS_DOC_STATUS_DEFAULTS = ["To do", "Waiting", "Done", "Needs action", "Archived"]

export interface SSDocumentRow {
  id: string
  user_id: string
  title: string
  doc_type: string | null
  related_to: string | null
  issuer: string | null
  doc_date: string | null
  received_date: string | null
  reference_number: string | null
  status: string | null
  action_due: string | null
  tags: string[]
  notes: string | null
  file_path: string | null
  file_name: string | null
  file_type: string | null
  file_size: number | null
  page_count: number | null
  linked_correspondence_ids: string[]
  linked_medicare_item_ids: string[]
  linked_task_ids: string[]
  created_at: string
  updated_at: string
}

const LIGHT_DOC_COLUMNS =
  "id, user_id, title, doc_type, related_to, issuer, doc_date, received_date, reference_number, status, action_due, tags, notes, file_path, file_name, file_type, file_size, page_count, linked_correspondence_ids, linked_medicare_item_ids, linked_task_ids, created_at, updated_at"

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 KB"
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function sanitizeFileName(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_")
  return clean.slice(0, 120) || "document"
}

function isHeicFile(file: File): boolean {
  const t = (file.type || "").toLowerCase()
  const n = (file.name || "").toLowerCase()
  return t === "image/heic" || t === "image/heif" || n.endsWith(".heic") || n.endsWith(".heif")
}

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
}

function isSupportedImage(file: File): boolean {
  const t = (file.type || "").toLowerCase()
  const n = (file.name || "").toLowerCase()
  return (
    t === "image/jpeg" ||
    t === "image/png" ||
    t === "image/webp" ||
    n.endsWith(".jpg") ||
    n.endsWith(".jpeg") ||
    n.endsWith(".png") ||
    n.endsWith(".webp") ||
    isHeicFile(file)
  )
}

async function decodeImageElement(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void }> {
  // Try createImageBitmap first (handles EXIF orientation in modern browsers)
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => {
          ctx.drawImage(bitmap, 0, 0, w, h)
          bitmap.close()
        },
      }
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const w = img.naturalWidth || img.width
      const h = img.naturalHeight || img.height
      resolve({
        width: w,
        height: h,
        draw: (ctx, dw, dh) => {
          ctx.drawImage(img, 0, 0, dw, dh)
          URL.revokeObjectURL(url)
        },
      })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("Could not decode image in this browser."))
    }
    img.src = url
  })
}

async function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to compress image."))),
      mime,
      quality
    )
  })
}

export interface ProcessedPaperworkFile {
  file: File
  originalSize: number
  savedSize: number
  pageCount: number
  compressionNote: string | null
}

/**
 * Validates and optimizes a single uploaded file in the browser:
 * - PDF: kept as-is up to 10 MB.
 * - JPG / PNG / WebP / HEIC: resized to max 2000px at ~0.8 quality (targeting < 600 KB).
 */
export async function processPaperworkFile(rawFile: File): Promise<ProcessedPaperworkFile> {
  if (isPdfFile(rawFile)) {
    if (rawFile.size > MAX_PDF_BYTES) {
      throw new Error(`PDF is ${formatBytes(rawFile.size)} — maximum allowed is 10 MB.`)
    }
    return {
      file: rawFile,
      originalSize: rawFile.size,
      savedSize: rawFile.size,
      pageCount: 1,
      compressionNote: null,
    }
  }

  if (!isSupportedImage(rawFile)) {
    throw new Error("Unsupported file type. Allowed: PDF, JPG, PNG, WebP, or HEIC.")
  }

  let decoded: Awaited<ReturnType<typeof decodeImageElement>>
  try {
    decoded = await decodeImageElement(rawFile)
  } catch {
    if (isHeicFile(rawFile)) {
      throw new Error(
        "HEIC images cannot be decoded by this browser. Please convert to JPG/PNG or use Scan Pages."
      )
    }
    throw new Error("Could not read this image file. Try JPG, PNG, WebP, or PDF.")
  }

  const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(decoded.width, decoded.height))
  const targetW = Math.max(1, Math.round(decoded.width * scale))
  const targetH = Math.max(1, Math.round(decoded.height * scale))

  const canvas = document.createElement("canvas")
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Browser canvas is unavailable for image resizing.")
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, targetW, targetH)
  decoded.draw(ctx, targetW, targetH)

  let quality = 0.8
  let blob = await canvasToBlob(canvas, "image/jpeg", quality)
  while (blob.size > TARGET_IMAGE_BYTES && quality > 0.52) {
    quality = Math.max(0.5, quality - 0.08)
    blob = await canvasToBlob(canvas, "image/jpeg", quality)
  }

  const baseName = rawFile.name.replace(/\.[^.]+$/, "") || "scan"
  const outFile = new File([blob], `${sanitizeFileName(baseName)}.jpg`, { type: "image/jpeg" })

  const savedNote =
    outFile.size < rawFile.size
      ? `Saved ${formatBytes(outFile.size)} (was ${formatBytes(rawFile.size)})`
      : `Optimized ${formatBytes(outFile.size)}`

  return {
    file: outFile,
    originalSize: rawFile.size,
    savedSize: outFile.size,
    pageCount: 1,
    compressionNote: savedNote,
  }
}

/**
 * Combines multiple captured photos into ONE PDF in the browser using jsPDF.
 */
export async function combineScannedPagesToPdf(
  pageFiles: File[],
  titleBase = "scanned-document"
): Promise<ProcessedPaperworkFile> {
  if (!pageFiles.length) throw new Error("Add at least one page to build a PDF.")

  let totalOrig = 0
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter", compress: true })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 18

  for (let i = 0; i < pageFiles.length; i++) {
    totalOrig += pageFiles[i].size
    const processed = await processPaperworkFile(pageFiles[i])
    const dataUrl: string = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ""))
      reader.onerror = () => reject(new Error("Could not read scanned page."))
      reader.readAsDataURL(processed.file)
    })

    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ w: img.naturalWidth || 1000, h: img.naturalHeight || 1300 })
      img.onerror = () => resolve({ w: 1000, h: 1300 })
      img.src = dataUrl
    })

    if (i > 0) doc.addPage("letter", dims.w > dims.h ? "landscape" : "portrait")
    const curW = doc.internal.pageSize.getWidth()
    const curH = doc.internal.pageSize.getHeight()
    const availW = curW - margin * 2
    const availH = curH - margin * 2
    const ratio = Math.min(availW / dims.w, availH / dims.h)
    const drawW = dims.w * ratio
    const drawH = dims.h * ratio
    const x = (curW - drawW) / 2
    const y = (curH - drawH) / 2
    doc.addImage(dataUrl, "JPEG", x, y, drawW, drawH, undefined, "FAST")
  }

  const pdfBlob = doc.output("blob")
  if (pdfBlob.size > MAX_PDF_BYTES) {
    throw new Error(`Combined PDF is ${formatBytes(pdfBlob.size)} (max 10 MB). Try fewer pages.`)
  }
  const pdfFile = new File([pdfBlob], `${sanitizeFileName(titleBase)}.pdf`, { type: "application/pdf" })
  const savedNote = `Combined ${pageFiles.length} page${pageFiles.length === 1 ? "" : "s"} — Saved ${formatBytes(pdfFile.size)} (was ${formatBytes(totalOrig)})`

  return {
    file: pdfFile,
    originalSize: totalOrig,
    savedSize: pdfFile.size,
    pageCount: pageFiles.length,
    compressionNote: savedNote,
  }
}

export async function listSSDocuments(userId: string): Promise<{
  data: SSDocumentRow[]
  error: string | null
  missingTable?: boolean
}> {
  const { data, error } = await supabase
    .from("ss_documents")
    .select(LIGHT_DOC_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) {
    const msg = error.message || "Could not load paperwork documents."
    const missingTable = msg.includes("ss_documents") && (msg.includes("does not exist") || msg.includes("schema cache"))
    return { data: [], error: msg, missingTable }
  }

  const rows: SSDocumentRow[] = (data || []).map((r: any) => ({
    ...r,
    tags: Array.isArray(r.tags) ? r.tags : [],
    linked_correspondence_ids: Array.isArray(r.linked_correspondence_ids) ? r.linked_correspondence_ids : [],
    linked_medicare_item_ids: Array.isArray(r.linked_medicare_item_ids) ? r.linked_medicare_item_ids : [],
    linked_task_ids: Array.isArray(r.linked_task_ids) ? r.linked_task_ids : [],
  }))
  return { data: rows, error: null }
}

export async function uploadPaperworkToStorage(
  userId: string,
  docId: string,
  file: File
): Promise<{ file_path: string; file_name: string; file_type: string; file_size: number }> {
  const safeName = sanitizeFileName(file.name)
  const filePath = `${userId}/${docId}/${safeName}`
  const { error } = await supabase.storage.from(SS_PAPERWORK_BUCKET).upload(filePath, file, {
    contentType: file.type || "application/octet-stream",
    upsert: true,
  })
  if (error) {
    const msg = error.message || "Upload failed."
    if (msg.toLowerCase().includes("bucket") && msg.toLowerCase().includes("not found")) {
      throw new Error("Storage bucket 'ss-paperwork' does not exist yet. Run the SQL migration in Supabase.")
    }
    throw new Error(msg)
  }
  return {
    file_path: filePath,
    file_name: file.name,
    file_type: file.type || "application/octet-stream",
    file_size: file.size,
  }
}

export async function deletePaperworkFromStorage(filePath?: string | null): Promise<void> {
  if (!filePath) return
  await supabase.storage.from(SS_PAPERWORK_BUCKET).remove([filePath]).catch(() => {})
}

export async function createPaperworkSignedUrl(filePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(SS_PAPERWORK_BUCKET)
    .createSignedUrl(filePath, 300) // 5 minutes
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Could not create temporary download link.")
  }
  return data.signedUrl
}

export async function insertSSDocument(
  userId: string,
  docId: string,
  payload: Omit<SSDocumentRow, "id" | "user_id" | "created_at" | "updated_at">
): Promise<SSDocumentRow> {
  const nowIso = new Date().toISOString()
  const { data, error } = await supabase
    .from("ss_documents")
    .insert({
      id: docId,
      user_id: userId,
      ...payload,
      doc_date: payload.doc_date || null,
      received_date: payload.received_date || null,
      action_due: payload.action_due || null,
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select(LIGHT_DOC_COLUMNS)
    .single()

  if (error || !data) {
    throw new Error(error?.message || "Could not save document record.")
  }
  return {
    ...(data as any),
    tags: Array.isArray((data as any).tags) ? (data as any).tags : [],
    linked_correspondence_ids: Array.isArray((data as any).linked_correspondence_ids) ? (data as any).linked_correspondence_ids : [],
    linked_medicare_item_ids: Array.isArray((data as any).linked_medicare_item_ids) ? (data as any).linked_medicare_item_ids : [],
    linked_task_ids: Array.isArray((data as any).linked_task_ids) ? (data as any).linked_task_ids : [],
  }
}

export async function updateSSDocument(
  userId: string,
  docId: string,
  updates: Partial<Omit<SSDocumentRow, "id" | "user_id" | "created_at">>
): Promise<SSDocumentRow> {
  const cleanUpdates: Record<string, any> = {
    ...updates,
    updated_at: new Date().toISOString(),
  }
  if ("doc_date" in cleanUpdates && !cleanUpdates.doc_date) cleanUpdates.doc_date = null
  if ("received_date" in cleanUpdates && !cleanUpdates.received_date) cleanUpdates.received_date = null
  if ("action_due" in cleanUpdates && !cleanUpdates.action_due) cleanUpdates.action_due = null

  const { data, error } = await supabase
    .from("ss_documents")
    .update(cleanUpdates)
    .eq("id", docId)
    .eq("user_id", userId)
    .select(LIGHT_DOC_COLUMNS)
    .single()

  if (error || !data) {
    throw new Error(error?.message || "Could not update document record.")
  }
  return {
    ...(data as any),
    tags: Array.isArray((data as any).tags) ? (data as any).tags : [],
    linked_correspondence_ids: Array.isArray((data as any).linked_correspondence_ids) ? (data as any).linked_correspondence_ids : [],
    linked_medicare_item_ids: Array.isArray((data as any).linked_medicare_item_ids) ? (data as any).linked_medicare_item_ids : [],
    linked_task_ids: Array.isArray((data as any).linked_task_ids) ? (data as any).linked_task_ids : [],
  }
}

export async function deleteSSDocument(userId: string, doc: SSDocumentRow): Promise<void> {
  if (doc.file_path) {
    await deletePaperworkFromStorage(doc.file_path)
  }
  const { error } = await supabase
    .from("ss_documents")
    .delete()
    .eq("id", doc.id)
    .eq("user_id", userId)
  if (error) {
    throw new Error(error.message || "Could not delete document.")
  }
}
