import * as XLSX from 'xlsx'
import { newId } from './calculations'
import type { Attachment } from './types'

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024

export async function fileToAttachment(file: File): Promise<Attachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error('الحد الأقصى لحجم الملف المرفق 5 ميجابايت.')
  if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
    throw new Error('يمكن إرفاق صورة أو ملف PDF فقط.')
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('تعذرت قراءة الملف المحدد.'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') return reject(new Error('تعذر تحويل الملف المحدد.'))
      resolve({ id: newId(), name: file.name, type: file.type || 'application/octet-stream', size: file.size, dataUrl: reader.result })
    }
    reader.readAsDataURL(file)
  })
}

export function exportExcel(filename: string, sheetName: string, rows: Record<string, string | number | boolean | null>[]) {
  const workbook = XLSX.utils.book_new()
  const worksheet = XLSX.utils.json_to_sheet(rows)
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31) || 'سند')
  XLSX.writeFile(workbook, `${filename.replace(/[^\p{L}\p{N}_-]+/gu, '-')}.xlsx`)
}

export function downloadAttachment(attachment: Attachment) {
  const anchor = document.createElement('a')
  anchor.href = attachment.dataUrl
  anchor.download = attachment.name
  anchor.rel = 'noopener'
  anchor.click()
}

export function printDocument() {
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      window.setTimeout(() => window.print(), 100)
    })
  })
}

export function localToday() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export async function imageFileToAvatarDataUrl(file: File, size = 256): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('اختر ملف صورة صالحاً (PNG أو JPG أو WebP).')
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error('حجم الصورة يجب ألا يتجاوز 5 ميجابايت.')
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('تعذرت قراءة الصورة.'))
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('تعذرت قراءة الصورة.'))
    reader.readAsDataURL(file)
  })
  return new Promise((resolve) => {
    const img = new Image()
    img.onerror = () => resolve(rawUrl)
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(rawUrl)
        const minSide = Math.min(img.width, img.height)
        const sx = (img.width - minSide) / 2
        const sy = (img.height - minSide) / 2
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.84))
      } catch {
        resolve(rawUrl)
      }
    }
    img.src = rawUrl
  })
}
