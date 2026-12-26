import { amountToArabicWords, formatDate, invoiceTotals, newId, roundMoney } from './calculations'
import type { DateRangeOperation } from './batch'
import type { DocumentFile, Invoice, InvoiceAccent, InvoiceDocumentType, VaultData } from './types'

export interface PdfJpegPage {
  data: Uint8Array
  width: number
  height: number
}

const ACCENT_PALETTES: Record<
  InvoiceAccent,
  { primary: string; dark: string; soft: string; tint: string; border: string; badgeBg: string; badgeText: string }
> = {
  green: {
    primary: '#145c45',
    dark: '#0a3829',
    soft: '#eef7f2',
    tint: '#f6fbf8',
    border: '#cde3d6',
    badgeBg: '#dcfce7',
    badgeText: '#14532d',
  },
  blue: {
    primary: '#1d4ed8',
    dark: '#1e3a8a',
    soft: '#eff6ff',
    tint: '#f6faff',
    border: '#bfdbfe',
    badgeBg: '#dbeafe',
    badgeText: '#1e3a8a',
  },
  violet: {
    primary: '#6d28d9',
    dark: '#4c1d95',
    soft: '#f5f3ff',
    tint: '#faf8ff',
    border: '#ddd6fe',
    badgeBg: '#ede9fe',
    badgeText: '#4c1d95',
  },
  amber: {
    primary: '#b45309',
    dark: '#78350f',
    soft: '#fffbeb',
    tint: '#fffdf5',
    border: '#fde68a',
    badgeBg: '#fef3c7',
    badgeText: '#78350f',
  },
  rose: {
    primary: '#be123c',
    dark: '#881337',
    soft: '#fff1f2',
    tint: '#fff7f8',
    border: '#fecdd3',
    badgeBg: '#ffe4e6',
    badgeText: '#881337',
  },
  teal: {
    primary: '#0f766e',
    dark: '#134e4a',
    soft: '#f0fdfa',
    tint: '#f6fefc',
    border: '#99f6e4',
    badgeBg: '#ccfbf1',
    badgeText: '#134e4a',
  },
}

const DOC_TYPE_LABELS: Record<InvoiceDocumentType, string> = {
  sales: 'فاتورة مبيعات',
  purchase: 'فاتورة مشتريات',
  receipt: 'سند قبض',
  payment: 'سند صرف',
}

/**
 * Pure, dependency-free PDF 1.4 binary builder from JPEG canvas pages.
 * Produces standard A4 PDF pages with exact byte-offset xref table.
 */
export function buildPdfFromJpegPages(pages: PdfJpegPage[]): Uint8Array {
  if (!pages.length) {
    throw new Error('لا توجد صفحات لإنشاء ملف PDF.')
  }

  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []
  let byteLength = 0
  const offsets: number[] = []

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes)
    byteLength += bytes.length
  }

  const pushStr = (text: string) => {
    pushBytes(encoder.encode(text))
  }

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n')

  // Object 1: Catalog
  // Object 2: Pages
  // For each page i (0..n-1):
  //   Page object: 3 + i * 3
  //   Content object: 4 + i * 3
  //   Image object: 5 + i * 3
  const pageKids: string[] = []
  for (let i = 0; i < pages.length; i += 1) {
    pageKids.push(`${3 + i * 3} 0 R`)
  }

  offsets[1] = byteLength
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')

  offsets[2] = byteLength
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageKids.join(' ')}] /Count ${pages.length} >>\nendobj\n`)

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    const pageId = 3 + i * 3
    const contentId = 4 + i * 3
    const imageId = 5 + i * 3

    const contentStream = `q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n`
    const contentBytes = encoder.encode(contentStream)

    offsets[pageId] = byteLength
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    )

    offsets[contentId] = byteLength
    pushStr(
      `${contentId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`,
    )
    pushBytes(contentBytes)
    pushStr('endstream\nendobj\n')

    offsets[imageId] = byteLength
    pushStr(
      `${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.data.length} >>\nstream\n`,
    )
    pushBytes(page.data)
    pushStr('\nendstream\nendobj\n')
  }

  const totalObjects = 2 + pages.length * 3
  const xrefOffset = byteLength
  pushStr(`xref\n0 ${totalObjects + 1}\n`)
  pushStr('0000000000 65535 f \n')
  for (let id = 1; id <= totalObjects; id += 1) {
    const off = offsets[id] ?? 0
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`)
  }
  pushStr(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`)

  const output = new Uint8Array(byteLength)
  let cursor = 0
  for (const chunk of chunks) {
    output.set(chunk, cursor)
    cursor += chunk.length
  }
  return output
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? ''
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function loadImageSafe(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function formatNum(value: number, numberFormat: 'arabic' | 'latin') {
  const locale = numberFormat === 'latin' ? 'ar-YE-u-nu-latn' : 'ar-YE'
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)
}

function formatCur(value: number, currency: string, numberFormat: 'arabic' | 'latin') {
  return `${formatNum(value, numberFormat)} ${currency}`
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/)
  if (!words.length || !words[0]) return ['']
  const lines: string[] = []
  let current = words[0]
  for (let i = 1; i < words.length; i += 1) {
    const test = `${current} ${words[i]}`
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      lines.push(current)
      current = words[i]
    }
  }
  lines.push(current)
  return lines
}

function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let trimmed = text
  while (trimmed.length > 2 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1)
  }
  return `${trimmed}…`
}

export async function renderInvoicePdf(
  data: VaultData,
  invoice: Invoice,
  accentOverride?: InvoiceAccent,
): Promise<{ blob: Blob; filename: string; documentFile: DocumentFile }> {
  if (typeof document === 'undefined') {
    throw new Error('إنشاء PDF متاح داخل المتصفح فقط.')
  }
  if ('fonts' in document) {
    await document.fonts.ready.catch(() => undefined)
  }

  const PAGE_W = 1240
  const PAGE_H = 1754
  const MARGIN = 68
  const CONTENT_W = PAGE_W - MARGIN * 2

  const accent = accentOverride ?? invoice.accent ?? data.settings.invoiceAccent ?? 'green'
  const palette = ACCENT_PALETTES[accent] ?? ACCENT_PALETTES.green
  const currency = invoice.currency ?? data.settings.defaultCurrency
  const numberFormat = data.settings.numberFormat
  const dateFormat = data.settings.dateFormat
  const totals = invoiceTotals(invoice)
  const paid = invoice.status === 'paid' ? totals.total : 0
  const remaining = roundMoney(totals.total - paid)
  const docType = invoice.documentType ?? 'sales'
  const title = invoice.status === 'paid' && docType === 'sales' ? 'إيصال استلام' : DOC_TYPE_LABELS[docType]
  const statusText = invoice.status === 'paid' ? 'مكتمل / مدفوع' : invoice.status === 'issued' ? 'معتمد' : 'مسودة'
  const orgName = data.settings.organizationName?.trim() || data.profile.displayName.trim() || 'تطبيق سند'
  const orgSubline =
    [
      'تطبيق سند',
      data.settings.organizationPhone?.trim(),
      data.settings.organizationAddress?.trim(),
    ]
      .filter(Boolean)
      .join(' · ') || 'تطبيق سند · نظام الحسابات والفواتير المحلي'
  const dateTimeStr = formatDate(
    `${invoice.date}T${invoice.time ?? '12:00'}`,
    { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' },
    dateFormat,
  )
  const accountName = data.accounts.find((a) => a.id === invoice.accountId)?.name ?? 'الحساب الافتراضي'
  const personPhone = invoice.customerPersonId
    ? data.people.find((p) => p.id === invoice.customerPersonId)?.phone
    : undefined
  const amountWords = amountToArabicWords(totals.total, currency)

  const [logoImg, stampImg] = await Promise.all([
    loadImageSafe(data.settings.organizationLogo || '/assets/optimized/sanad-logo-navy-wide.webp'),
    loadImageSafe(data.settings.organizationStamp),
  ])

  const fontStack = '"Cairo", "Tajawal", "Noto Sans Arabic", Tahoma, Arial, sans-serif'
  const pages: PdfJpegPage[] = []

  function createPageCanvas() {
    const canvas = document.createElement('canvas')
    canvas.width = PAGE_W
    canvas.height = PAGE_H
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('تعذر تهيئة محرك الرسم لملف PDF.')
    ctx.direction = 'rtl'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, PAGE_W, PAGE_H)

    // Subtle colored page top trim
    ctx.fillStyle = palette.primary
    ctx.fillRect(0, 0, PAGE_W, 12)
    return { canvas, ctx }
  }

  function finalizePage(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, pageIndex: number) {
    // Footer bar
    const footerY = PAGE_H - 78
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(MARGIN, footerY)
    ctx.lineTo(PAGE_W - MARGIN, footerY)
    ctx.stroke()

    ctx.direction = 'rtl'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#475569'
    ctx.font = `700 18px ${fontStack}`
    ctx.textAlign = 'right'
    ctx.fillText(`صادر من تطبيق سند · ${orgName}`, PAGE_W - MARGIN, footerY + 30)

    ctx.fillStyle = '#64748b'
    ctx.font = `600 17px ${fontStack}`
    ctx.textAlign = 'left'
    ctx.fillText(`صفحة ${formatNum(pageIndex + 1, numberFormat)} · ${invoice.number}`, MARGIN, footerY + 30)

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.93)
    pages.push({ data: dataUrlToUint8Array(jpegDataUrl), width: PAGE_W, height: PAGE_H })
  }

  function drawHeaderBanner(ctx: CanvasRenderingContext2D, compact: boolean): number {
    const bannerY = 44
    const bannerH = compact ? 116 : 162
    const grad = ctx.createLinearGradient(PAGE_W - MARGIN, bannerY, MARGIN, bannerY + bannerH)
    grad.addColorStop(0, palette.primary)
    grad.addColorStop(1, palette.dark)
    ctx.fillStyle = grad
    drawRoundedRect(ctx, MARGIN, bannerY, CONTENT_W, bannerH, 22)
    ctx.fill()

    // Gold decorative corner ring inside header
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(MARGIN + 70, bannerY + bannerH / 2, 110, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()

    // Organization emblem / logo on the right inside a crisp white rounded badge
    const isCustomLogo = Boolean(data.settings.organizationLogo)
    const boxH = compact ? 58 : 76
    const boxW = isCustomLogo ? boxH : compact ? 96 : 128
    const logoX = PAGE_W - MARGIN - 28 - boxW
    const logoY = bannerY + (bannerH - boxH) / 2
    ctx.fillStyle = '#ffffff'
    drawRoundedRect(ctx, logoX, logoY, boxW, boxH, 15)
    ctx.fill()
    if (logoImg) {
      const padX = isCustomLogo ? 6 : 10
      const padY = isCustomLogo ? 6 : 8
      const innerW = boxW - padX * 2
      const innerH = boxH - padY * 2
      const natW = logoImg.naturalWidth || innerW
      const natH = logoImg.naturalHeight || innerH
      // Contain-fit preserving exact aspect ratio with no distortion or clipping
      const scale = Math.min(innerW / natW, innerH / natH)
      const drawW = natW * scale
      const drawH = natH * scale
      const drawX = logoX + (boxW - drawW) / 2
      const drawY = logoY + (boxH - drawH) / 2
      ctx.save()
      drawRoundedRect(ctx, logoX + 2, logoY + 2, boxW - 4, boxH - 4, 13)
      ctx.clip()
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH)
      ctx.restore()
    } else {
      ctx.fillStyle = palette.dark
      ctx.font = `800 ${compact ? 30 : 38}px ${fontStack}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('سند', logoX + boxW / 2, logoY + boxH / 2 + 2)
    }

    // Organization Title & Subline
    const textRightX = logoX - 22
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 ${compact ? 26 : 33}px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, orgName, CONTENT_W - (boxW + 390)), textRightX, bannerY + (compact ? 42 : 58))

    ctx.fillStyle = 'rgba(255,255,255,0.86)'
    ctx.font = `600 ${compact ? 17 : 19}px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, orgSubline, CONTENT_W - (boxW + 390)), textRightX, bannerY + (compact ? 78 : 104))

    // Left: Document Title & Status Pill
    ctx.textAlign = 'left'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 ${compact ? 26 : 32}px ${fontStack}`
    ctx.fillText(title, MARGIN + 28, bannerY + (compact ? 40 : 54))

    const badgeW = 166
    const badgeH = 38
    const badgeX = MARGIN + 28
    const badgeY = bannerY + (compact ? 64 : 84)
    ctx.fillStyle = palette.badgeBg
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 10)
    ctx.fill()
    ctx.fillStyle = palette.badgeText
    ctx.font = `800 18px ${fontStack}`
    ctx.textAlign = 'center'
    ctx.fillText(statusText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1)

    return bannerY + bannerH + 24
  }

  function drawTableHeader(ctx: CanvasRenderingContext2D, y: number): { nextY: number; cols: { x: number; w: number; align: CanvasTextAlign; label: string }[] } {
    const rowH = 54
    // Cols from right to left (RTL): #, Description, Qty, Unit Price, Total
    const wNum = 74
    const wQty = 118
    const wPrice = 200
    const wTotal = 220
    const wDesc = CONTENT_W - (wNum + wQty + wPrice + wTotal)

    const xTotal = MARGIN
    const xPrice = xTotal + wTotal
    const xQty = xPrice + wPrice
    const xDesc = xQty + wQty
    const xNum = xDesc + wDesc

    const cols: { x: number; w: number; align: CanvasTextAlign; label: string }[] = [
      { x: xNum, w: wNum, align: 'center', label: '#' },
      { x: xDesc, w: wDesc, align: 'right', label: 'البيان / الصنف' },
      { x: xQty, w: wQty, align: 'center', label: 'الكمية' },
      { x: xPrice, w: wPrice, align: 'center', label: 'سعر الوحدة' },
      { x: xTotal, w: wTotal, align: 'center', label: 'الإجمالي' },
    ]

    ctx.fillStyle = palette.primary
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, rowH, 12)
    ctx.fill()
    // Square bottom corners of table header so body borders join flush
    ctx.fillRect(MARGIN, y + rowH - 12, CONTENT_W, 12)

    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 19px ${fontStack}`
    for (const col of cols) {
      if (col.align === 'right') {
        ctx.textAlign = 'right'
        ctx.fillText(col.label, col.x + col.w - 18, y + rowH / 2 + 1)
      } else {
        ctx.textAlign = 'center'
        ctx.fillText(col.label, col.x + col.w / 2, y + rowH / 2 + 1)
      }
    }

    // Subtle vertical white dividers inside header
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 1.5
    for (const xEdge of [xPrice, xQty, xDesc, xNum]) {
      ctx.beginPath()
      ctx.moveTo(xEdge, y + 10)
      ctx.lineTo(xEdge, y + rowH - 10)
      ctx.stroke()
    }

    return { nextY: y + rowH, cols }
  }

  let { canvas, ctx } = createPageCanvas()
  let y = drawHeaderBanner(ctx, false)

  // Structured 4-box metadata grid (2 rows x 2 cols)
  const metaGap = 16
  const metaColW = (CONTENT_W - metaGap) / 2
  const metaBoxH = 84
  const metaCards = [
    { label: 'الطرف / العميل', value: personPhone ? `${invoice.customer} (${personPhone})` : invoice.customer || '—' },
    { label: 'رقم المستند', value: invoice.number },
    { label: 'الحساب المالي والعملة', value: `${accountName} · ${currency}` },
    { label: 'التاريخ والوقت', value: dateTimeStr },
  ]
  for (let i = 0; i < metaCards.length; i += 1) {
    const col = i % 2 // 0 = right box, 1 = left box
    const row = Math.floor(i / 2)
    const boxX = col === 0 ? PAGE_W - MARGIN - metaColW : MARGIN
    const boxY = y + row * (metaBoxH + 12)

    ctx.fillStyle = palette.tint
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.5
    drawRoundedRect(ctx, boxX, boxY, metaColW, metaBoxH, 14)
    ctx.fill()
    ctx.stroke()

    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#64748b'
    ctx.font = `700 16px ${fontStack}`
    ctx.fillText(metaCards[i].label, boxX + metaColW - 18, boxY + 26)

    ctx.fillStyle = '#0f172a'
    ctx.font = `800 21px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, metaCards[i].value, metaColW - 36), boxX + metaColW - 18, boxY + 58)
  }
  y += metaBoxH * 2 + 28

  // Highlighted Colored Amount & Arabic Words Box
  const highlightH = amountWords ? 118 : 88
  ctx.fillStyle = palette.soft
  ctx.strokeStyle = palette.primary
  ctx.lineWidth = 2
  drawRoundedRect(ctx, MARGIN, y, CONTENT_W, highlightH, 16)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = palette.dark
  ctx.font = `700 18px ${fontStack}`
  ctx.fillText('الإجمالي الصافي للمستند', PAGE_W - MARGIN - 24, y + 32)

  ctx.textAlign = 'left'
  ctx.fillStyle = palette.primary
  ctx.font = `800 34px ${fontStack}`
  ctx.fillText(formatCur(totals.total, currency, numberFormat), MARGIN + 24, y + 40)

  if (amountWords) {
    ctx.textAlign = 'right'
    ctx.fillStyle = palette.dark
    ctx.font = `700 18px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, `المبلغ كتابةً: ${amountWords}`, CONTENT_W - 48), PAGE_W - MARGIN - 24, y + 84)
  }
  y += highlightH + 24

  // Table Header
  let tableLayout = drawTableHeader(ctx, y)
  y = tableLayout.nextY

  // Render rows with automatic pagination
  const ROW_H = 54
  const BOTTOM_SAFE_Y = PAGE_H - 110
  for (let i = 0; i < invoice.lines.length; i += 1) {
    const line = invoice.lines[i]
    if (y + ROW_H > BOTTOM_SAFE_Y) {
      // Close table outer bottom border on current page
      ctx.strokeStyle = palette.border
      ctx.lineWidth = 1.5
      ctx.strokeRect(MARGIN, y - 0.5, CONTENT_W, 0.5)
      finalizePage(canvas, ctx, pages.length)
      const next = createPageCanvas()
      canvas = next.canvas
      ctx = next.ctx
      y = drawHeaderBanner(ctx, true)
      tableLayout = drawTableHeader(ctx, y)
      y = tableLayout.nextY
    }

    const rowBg = i % 2 === 1 ? palette.tint : '#ffffff'
    ctx.fillStyle = rowBg
    ctx.fillRect(MARGIN, y, CONTENT_W, ROW_H)

    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.2
    ctx.strokeRect(MARGIN, y, CONTENT_W, ROW_H)

    const [cNum, cDesc, cQty, cPrice, cTotal] = tableLayout.cols
    for (const col of [cTotal, cPrice, cQty, cDesc]) {
      ctx.beginPath()
      ctx.moveTo(col.x + col.w, y)
      ctx.lineTo(col.x + col.w, y + ROW_H)
      ctx.stroke()
    }

    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#475569'
    ctx.font = `700 18px ${fontStack}`
    ctx.textAlign = 'center'
    ctx.fillText(String(i + 1).padStart(2, '0'), cNum.x + cNum.w / 2, y + ROW_H / 2 + 1)

    ctx.fillStyle = '#0f172a'
    ctx.font = `700 19px ${fontStack}`
    ctx.textAlign = 'right'
    ctx.fillText(truncateToWidth(ctx, line.description, cDesc.w - 30), cDesc.x + cDesc.w - 16, y + ROW_H / 2 + 1)

    ctx.font = `700 18px ${fontStack}`
    ctx.textAlign = 'center'
    ctx.fillText(formatNum(line.quantity, numberFormat), cQty.x + cQty.w / 2, y + ROW_H / 2 + 1)
    ctx.fillText(formatNum(line.unitPrice, numberFormat), cPrice.x + cPrice.w / 2, y + ROW_H / 2 + 1)

    ctx.fillStyle = palette.dark
    ctx.font = `800 19px ${fontStack}`
    ctx.fillText(formatNum(roundMoney(line.quantity * line.unitPrice), numberFormat), cTotal.x + cTotal.w / 2, y + ROW_H / 2 + 1)

    y += ROW_H
  }
  y += 24

  // Calculate height needed for totals + notes + signature block
  const summaryRows: { label: string; value: string; highlight?: boolean; warn?: boolean }[] = [
    { label: 'المجموع قبل الخصم والضريبة', value: formatCur(totals.subtotal, currency, numberFormat) },
  ]
  if (invoice.discount > 0) {
    summaryRows.push({ label: 'الخصم', value: `− ${formatCur(invoice.discount, currency, numberFormat)}` })
  }
  if (invoice.taxRate > 0) {
    summaryRows.push({ label: `الضريبة (${formatNum(invoice.taxRate, numberFormat)}%)`, value: formatCur(totals.tax, currency, numberFormat) })
  }
  summaryRows.push({ label: 'الإجمالي الصافي', value: formatCur(totals.total, currency, numberFormat), highlight: true })
  summaryRows.push({ label: 'المبلغ المدفوع', value: formatCur(paid, currency, numberFormat) })
  if (remaining > 0) {
    summaryRows.push({ label: 'المتبقي المستحق', value: formatCur(remaining, currency, numberFormat), warn: true })
  }

  const totalsBlockH = summaryRows.length * 46 + 12
  const noteLines = invoice.notes ? wrapTextLines(ctx, `ملاحظات: ${invoice.notes}`, CONTENT_W - 44) : []
  const notesBlockH = noteLines.length ? noteLines.length * 30 + 36 : 0
  const signBlockH = invoice.signature || stampImg ? 138 : 0

  if (y + totalsBlockH + notesBlockH + signBlockH > BOTTOM_SAFE_Y) {
    finalizePage(canvas, ctx, pages.length)
    const next = createPageCanvas()
    canvas = next.canvas
    ctx = next.ctx
    y = drawHeaderBanner(ctx, true)
  }

  // Structured Totals Table (left-aligned half-to-full card)
  const totalsW = Math.min(CONTENT_W, 560)
  const totalsX = MARGIN
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = palette.border
  ctx.lineWidth = 1.8
  drawRoundedRect(ctx, totalsX, y, totalsW, summaryRows.length * 46, 14)
  ctx.fill()
  ctx.stroke()

  for (let r = 0; r < summaryRows.length; r += 1) {
    const row = summaryRows[r]
    const ry = y + r * 46
    if (row.highlight) {
      ctx.fillStyle = palette.soft
      ctx.fillRect(totalsX + 1, ry + 1, totalsW - 2, 44)
    }
    if (r > 0) {
      ctx.strokeStyle = palette.border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(totalsX, ry)
      ctx.lineTo(totalsX + totalsW, ry)
      ctx.stroke()
    }
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    ctx.fillStyle = row.highlight ? palette.dark : row.warn ? '#b45309' : '#475569'
    ctx.font = `${row.highlight ? 800 : 700} 18px ${fontStack}`
    ctx.fillText(row.label, totalsX + totalsW - 18, ry + 23)

    ctx.textAlign = 'left'
    ctx.fillStyle = row.highlight ? palette.primary : row.warn ? '#b45309' : '#0f172a'
    ctx.font = `800 ${row.highlight ? 21 : 18}px ${fontStack}`
    ctx.fillText(row.value, totalsX + 18, ry + 23)
  }
  y += summaryRows.length * 46 + 22

  if (noteLines.length) {
    ctx.fillStyle = palette.tint
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.4
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, notesBlockH, 14)
    ctx.fill()
    ctx.stroke()

    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#334155'
    ctx.font = `600 18px ${fontStack}`
    noteLines.forEach((nLine, idx) => {
      ctx.fillText(nLine, PAGE_W - MARGIN - 20, y + 16 + idx * 30)
    })
    y += notesBlockH + 20
  }

  if (invoice.signature || stampImg) {
    if (invoice.signature) {
      ctx.fillStyle = '#64748b'
      ctx.font = `700 16px ${fontStack}`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText('التوقيع والاعتماد', PAGE_W - MARGIN, y + 24)
      ctx.fillStyle = '#0f172a'
      ctx.font = `800 22px ${fontStack}`
      ctx.fillText(invoice.signature, PAGE_W - MARGIN, y + 62)
      ctx.strokeStyle = palette.border
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(PAGE_W - MARGIN - 220, y + 88)
      ctx.lineTo(PAGE_W - MARGIN, y + 88)
      ctx.stroke()
    }
    if (stampImg) {
      ctx.drawImage(stampImg, MARGIN, y, 128, 128)
    }
  }

  finalizePage(canvas, ctx, pages.length)

  const pdfBytes = buildPdfFromJpegPages(pages)
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' })
  const safeNum = invoice.number.replace(/[^\p{L}\p{N}_-]+/gu, '-')
  const filename = `sind-${safeNum}.pdf`

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('تعذر تجهيز مستند PDF للحفظ.'))
    }
    reader.onerror = () => reject(new Error('تعذرت قراءة مستند PDF.'))
    reader.readAsDataURL(blob)
  })

  const documentFile: DocumentFile = {
    id: newId(),
    name: filename,
    type: 'application/pdf',
    size: blob.size,
    dataUrl,
    addedAt: new Date().toISOString(),
    note: `${title} · ${invoice.customer} · ${formatCur(totals.total, currency, numberFormat)}`,
  }

  return { blob, filename, documentFile }
}

export interface OperationsPdfOptions {
  operations: DateRangeOperation[]
  title?: string
  accountName?: string
  partyName?: string
  dateFrom?: string
  dateTo?: string
  currency: string
  accent?: InvoiceAccent
  notes?: string
  signature?: string
  documentType?: InvoiceDocumentType
  openingBalance?: number
}

/**
 * Generates a crisp, structured, RTL tabular A4 PDF for either a full account
 * statement or any filtered set of operations (date range / person / category).
 * Columns: # | التاريخ | النوع | الاسم / الطرف | العملية / البيان | المبلغ
 */
export async function renderOperationsPdf(
  data: VaultData,
  options: OperationsPdfOptions,
): Promise<{ blob: Blob; filename: string; documentFile: DocumentFile }> {
  if (typeof document === 'undefined') {
    throw new Error('إنشاء PDF متاح داخل المتصفح فقط.')
  }
  if (!options.operations.length) {
    throw new Error('لا توجد عمليات لتصديرها إلى PDF.')
  }
  if ('fonts' in document) {
    await document.fonts.ready.catch(() => undefined)
  }

  const PAGE_W = 1240
  const PAGE_H = 1754
  const MARGIN = 58
  const CONTENT_W = PAGE_W - MARGIN * 2

  const accent = options.accent ?? data.settings.invoiceAccent ?? 'rose'
  const palette = ACCENT_PALETTES[accent] ?? ACCENT_PALETTES.rose
  const currency = options.currency || data.settings.defaultCurrency
  const numberFormat = data.settings.numberFormat
  const dateFormat = data.settings.dateFormat
  const isFullRange = !options.dateFrom && !options.dateTo
  const docTitle =
    options.title?.trim() ||
    (isFullRange
      ? options.accountName
        ? `كشف حساب كامل · ${options.accountName}`
        : 'كشف حساب كامل'
      : options.documentType
        ? `${DOC_TYPE_LABELS[options.documentType]} · مجدولة`
        : 'فاتورة وكشف عمليات')
  const ownerName = data.settings.organizationName?.trim() || data.profile.displayName.trim() || ''
  const appHeader = 'تطبيق سند'
  const orgSubline =
    [ownerName, data.settings.organizationPhone?.trim(), data.settings.organizationAddress?.trim()]
      .filter(Boolean)
      .join(' · ') || 'نظام الحسابات والفواتير والديون المحلي'

  const periodLabel = isFullRange
    ? 'الحساب كامل · جميع العمليات المسجلة'
    : options.dateFrom && options.dateTo
      ? `من ${options.dateFrom} إلى ${options.dateTo}`
      : options.dateFrom
        ? `من ${options.dateFrom} حتى الآن`
        : `حتى ${options.dateTo}`

  const issuedAtStr = formatDate(
    new Date().toISOString(),
    { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
    dateFormat,
  )
  const refCode = `SND-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(options.operations.length).padStart(3, '0')}`

  // Sort chronologically (oldest → newest) for clean ledger readability
  const sortedOps = [...options.operations].sort((a, b) =>
    `${a.date}T${a.time || '00:00'}`.localeCompare(`${b.date}T${b.time || '00:00'}`),
  )

  let inflows = 0
  let outflows = 0
  let grossTotal = 0
  for (const op of sortedOps) {
    grossTotal = roundMoney(grossTotal + op.amount)
    if (op.signedDelta > 0) inflows = roundMoney(inflows + op.amount)
    else if (op.signedDelta < 0) outflows = roundMoney(outflows + op.amount)
  }
  const openingBalance = roundMoney(options.openingBalance ?? 0)
  const netMovement = roundMoney(inflows - outflows)
  const closingBalance = roundMoney(openingBalance + netMovement)
  const hasOpening = typeof options.openingBalance === 'number' && options.openingBalance !== 0

  const [logoImg, stampImg] = await Promise.all([
    loadImageSafe(data.settings.organizationLogo || '/assets/optimized/sanad-logo-navy-wide.webp'),
    loadImageSafe(data.settings.organizationStamp),
  ])

  const fontStack = '"Cairo", "Tajawal", "Noto Sans Arabic", Tahoma, Arial, sans-serif'
  const canvasPages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] = []

  function createPageCanvas() {
    const canvas = document.createElement('canvas')
    canvas.width = PAGE_W
    canvas.height = PAGE_H
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('تعذر تهيئة محرك الرسم لملف PDF.')
    ctx.direction = 'rtl'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, PAGE_W, PAGE_H)

    ctx.fillStyle = palette.primary
    ctx.fillRect(0, 0, PAGE_W, 12)
    return { canvas, ctx }
  }

  function drawHeaderBanner(ctx: CanvasRenderingContext2D, compact: boolean): number {
    const bannerY = 40
    const bannerH = compact ? 106 : 154
    const grad = ctx.createLinearGradient(PAGE_W - MARGIN, bannerY, MARGIN, bannerY + bannerH)
    grad.addColorStop(0, palette.primary)
    grad.addColorStop(1, palette.dark)
    ctx.fillStyle = grad
    drawRoundedRect(ctx, MARGIN, bannerY, CONTENT_W, bannerH, 22)
    ctx.fill()

    // Subtle decorative circle on left
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(MARGIN + 70, bannerY + bannerH / 2, 96, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()

    // App Logo box on right inside a crisp white rounded badge
    const isCustomLogo = Boolean(data.settings.organizationLogo)
    const boxH = compact ? 56 : 76
    const boxW = isCustomLogo ? boxH : compact ? 92 : 126
    const logoX = PAGE_W - MARGIN - 26 - boxW
    const logoY = bannerY + (bannerH - boxH) / 2
    ctx.fillStyle = '#ffffff'
    drawRoundedRect(ctx, logoX, logoY, boxW, boxH, 15)
    ctx.fill()
    if (logoImg) {
      const padX = isCustomLogo ? 6 : 10
      const padY = isCustomLogo ? 6 : 8
      const innerW = boxW - padX * 2
      const innerH = boxH - padY * 2
      const natW = logoImg.naturalWidth || innerW
      const natH = logoImg.naturalHeight || innerH
      const scale = Math.min(innerW / natW, innerH / natH)
      const drawW = natW * scale
      const drawH = natH * scale
      const drawX = logoX + (boxW - drawW) / 2
      const drawY = logoY + (boxH - drawH) / 2
      ctx.save()
      drawRoundedRect(ctx, logoX + 2, logoY + 2, boxW - 4, boxH - 4, 13)
      ctx.clip()
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH)
      ctx.restore()
    } else {
      ctx.fillStyle = palette.dark
      ctx.font = `800 ${compact ? 28 : 38}px ${fontStack}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('سند', logoX + boxW / 2, logoY + boxH / 2 + 2)
    }

    // Right: App Name + Owner/Org Subline
    const textRightX = logoX - 20
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 ${compact ? 25 : 33}px ${fontStack}`
    ctx.fillText(appHeader, textRightX, bannerY + (compact ? 38 : 54))

    ctx.fillStyle = 'rgba(255,255,255,0.88)'
    ctx.font = `600 ${compact ? 16 : 19}px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, orgSubline, CONTENT_W - (boxW + 410)), textRightX, bannerY + (compact ? 72 : 100))

    // Left: Report Title + Ref badge
    ctx.textAlign = 'left'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 ${compact ? 22 : 28}px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, docTitle, CONTENT_W - 420), MARGIN + 26, bannerY + (compact ? 36 : 52))

    const badgeText = `${currency} · ${refCode}`
    ctx.font = `800 16px ${fontStack}`
    const badgeW = Math.min(260, Math.max(176, ctx.measureText(badgeText).width + 30))
    const badgeH = 34
    const badgeX = MARGIN + 26
    const badgeY = bannerY + (compact ? 58 : 86)
    ctx.fillStyle = palette.badgeBg
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 10)
    ctx.fill()
    ctx.fillStyle = palette.badgeText
    ctx.textAlign = 'center'
    ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1)

    return bannerY + bannerH + 20
  }

  function drawTableHeader(
    ctx: CanvasRenderingContext2D,
    y: number,
  ): { nextY: number; cols: { x: number; w: number; align: CanvasTextAlign; label: string }[] } {
    const rowH = 54
    // Exact RTL columns from right to left: #, التاريخ, النوع, الاسم / الطرف, العملية / البيان, المبلغ
    const wNum = 58
    const wDate = 152
    const wType = 148
    const wName = 200
    const wAmount = 190
    const wDesc = CONTENT_W - (wNum + wDate + wType + wName + wAmount)

    const xAmount = MARGIN
    const xDesc = xAmount + wAmount
    const xName = xDesc + wDesc
    const xType = xName + wName
    const xDate = xType + wType
    const xNum = xDate + wDate

    const cols: { x: number; w: number; align: CanvasTextAlign; label: string }[] = [
      { x: xNum, w: wNum, align: 'center', label: '#' },
      { x: xDate, w: wDate, align: 'center', label: 'التاريخ' },
      { x: xType, w: wType, align: 'center', label: 'النوع' },
      { x: xName, w: wName, align: 'right', label: 'الاسم / الطرف' },
      { x: xDesc, w: wDesc, align: 'right', label: 'العملية / البيان' },
      { x: xAmount, w: wAmount, align: 'center', label: 'المبلغ' },
    ]

    ctx.fillStyle = palette.primary
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, rowH, 12)
    ctx.fill()
    ctx.fillRect(MARGIN, y + rowH - 12, CONTENT_W, 12)

    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 18px ${fontStack}`
    for (const col of cols) {
      if (col.align === 'right') {
        ctx.textAlign = 'right'
        ctx.fillText(col.label, col.x + col.w - 14, y + rowH / 2 + 1)
      } else {
        ctx.textAlign = 'center'
        ctx.fillText(col.label, col.x + col.w / 2, y + rowH / 2 + 1)
      }
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.24)'
    ctx.lineWidth = 1.4
    for (const xEdge of [xDesc, xName, xType, xDate, xNum]) {
      ctx.beginPath()
      ctx.moveTo(xEdge, y + 10)
      ctx.lineTo(xEdge, y + rowH - 10)
      ctx.stroke()
    }

    return { nextY: y + rowH, cols }
  }

  let current = createPageCanvas()
  canvasPages.push(current)
  let { ctx } = current
  let y = drawHeaderBanner(ctx, false)

  // 2x2 Metadata grid
  const metaGap = 14
  const metaColW = (CONTENT_W - metaGap) / 2
  const metaBoxH = 78
  const accountLabel = options.accountName?.trim() || 'جميع الحسابات'
  const partyLabel = options.partyName?.trim() || ownerName || 'الكل'
  const metaCards = [
    { label: 'الحساب / النطاق', value: accountLabel },
    { label: 'الاسم / الطرف', value: partyLabel },
    { label: 'الفترة الزمنية', value: periodLabel },
    { label: 'تاريخ الإصدار والعملة', value: `${issuedAtStr} · ${currency}` },
  ]
  for (let i = 0; i < metaCards.length; i += 1) {
    const col = i % 2
    const row = Math.floor(i / 2)
    const boxX = col === 0 ? PAGE_W - MARGIN - metaColW : MARGIN
    const boxY = y + row * (metaBoxH + 10)

    ctx.fillStyle = palette.tint
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.4
    drawRoundedRect(ctx, boxX, boxY, metaColW, metaBoxH, 14)
    ctx.fill()
    ctx.stroke()

    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#64748b'
    ctx.font = `700 15px ${fontStack}`
    ctx.fillText(metaCards[i].label, boxX + metaColW - 16, boxY + 24)

    ctx.fillStyle = '#0f172a'
    ctx.font = `800 19px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, metaCards[i].value, metaColW - 32), boxX + metaColW - 16, boxY + 53)
  }
  y += metaBoxH * 2 + 24

  // 4-Card Summary Strip
  const statGap = 12
  const statCount = 4
  const statW = (CONTENT_W - statGap * (statCount - 1)) / statCount
  const statH = 90
  const stats: { label: string; value: string; color: string; bg: string; border: string }[] = [
    {
      label: 'عدد العمليات',
      value: formatNum(sortedOps.length, numberFormat),
      color: '#0f172a',
      bg: '#f8fafc',
      border: '#cbd5e1',
    },
    {
      label: 'إجمالي الوارد (+)',
      value: formatCur(inflows, currency, numberFormat),
      color: '#15803d',
      bg: '#f0fdf4',
      border: '#bbf7d0',
    },
    {
      label: 'إجمالي المصروف (−)',
      value: formatCur(outflows, currency, numberFormat),
      color: '#b91c1c',
      bg: '#fef2f2',
      border: '#fecaca',
    },
    {
      label: hasOpening ? 'الرصيد الختامي' : 'صافي الحركة',
      value: formatCur(hasOpening ? closingBalance : netMovement, currency, numberFormat),
      color: palette.dark,
      bg: palette.soft,
      border: palette.primary,
    },
  ]
  for (let i = 0; i < stats.length; i += 1) {
    // RTL placement: index 0 on rightmost
    const sx = PAGE_W - MARGIN - (i + 1) * statW - i * statGap
    const st = stats[i]
    ctx.fillStyle = st.bg
    ctx.strokeStyle = st.border
    ctx.lineWidth = i === 3 ? 2 : 1.4
    drawRoundedRect(ctx, sx, y, statW, statH, 14)
    ctx.fill()
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#475569'
    ctx.font = `700 15px ${fontStack}`
    ctx.fillText(st.label, sx + statW / 2, y + 29)

    ctx.fillStyle = st.color
    ctx.font = `800 20px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, st.value, statW - 18), sx + statW / 2, y + 61)
  }
  y += statH + 18

  if (hasOpening) {
    ctx.fillStyle = palette.tint
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.2
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 42, 10)
    ctx.fill()
    ctx.stroke()
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#475569'
    ctx.font = `700 16px ${fontStack}`
    ctx.fillText(`الرصيد الافتتاحي للحساب: ${formatCur(openingBalance, currency, numberFormat)}`, PAGE_W - MARGIN - 16, y + 21)
    y += 54
  }

  // Table header
  let tableLayout = drawTableHeader(ctx, y)
  y = tableLayout.nextY

  const ROW_H = 56
  const BOTTOM_SAFE_Y = PAGE_H - 114
  for (let i = 0; i < sortedOps.length; i += 1) {
    const op = sortedOps[i]
    if (y + ROW_H > BOTTOM_SAFE_Y) {
      current = createPageCanvas()
      canvasPages.push(current)
      ctx = current.ctx
      y = drawHeaderBanner(ctx, true)
      tableLayout = drawTableHeader(ctx, y)
      y = tableLayout.nextY
    }

    const rowBg = i % 2 === 1 ? palette.tint : '#ffffff'
    ctx.fillStyle = rowBg
    ctx.fillRect(MARGIN, y, CONTENT_W, ROW_H)

    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.1
    ctx.strokeRect(MARGIN, y, CONTENT_W, ROW_H)

    const [cNum, cDate, cType, cName, cDesc, cAmount] = tableLayout.cols
    for (const col of [cAmount, cDesc, cName, cType, cDate]) {
      ctx.beginPath()
      ctx.moveTo(col.x + col.w, y)
      ctx.lineTo(col.x + col.w, y + ROW_H)
      ctx.stroke()
    }

    ctx.textBaseline = 'middle'

    // #
    ctx.fillStyle = '#475569'
    ctx.font = `700 16px ${fontStack}`
    ctx.textAlign = 'center'
    ctx.fillText(String(i + 1).padStart(2, '0'), cNum.x + cNum.w / 2, y + ROW_H / 2 + 1)

    // التاريخ
    ctx.fillStyle = '#0f172a'
    ctx.font = `700 16px ${fontStack}`
    ctx.textAlign = 'center'
    const shortDate = formatDate(op.date, { year: 'numeric', month: '2-digit', day: '2-digit' }, dateFormat)
    ctx.fillText(truncateToWidth(ctx, shortDate, cDate.w - 14), cDate.x + cDate.w / 2, y + (op.time ? ROW_H / 2 - 7 : ROW_H / 2 + 1))
    if (op.time) {
      ctx.fillStyle = '#64748b'
      ctx.font = `600 13px ${fontStack}`
      ctx.fillText(op.time, cDate.x + cDate.w / 2, y + ROW_H / 2 + 13)
    }

    // النوع (pill badge)
    const isIn = op.signedDelta > 0
    const isOut = op.signedDelta < 0
    const pillBg = isIn ? '#dcfce7' : isOut ? '#fee2e2' : '#f1f5f9'
    const pillText = isIn ? '#14532d' : isOut ? '#991b1b' : '#334155'
    const pillW = cType.w - 22
    const pillH = 30
    ctx.fillStyle = pillBg
    drawRoundedRect(ctx, cType.x + 11, y + (ROW_H - pillH) / 2, pillW, pillH, 9)
    ctx.fill()
    ctx.fillStyle = pillText
    ctx.font = `800 14px ${fontStack}`
    ctx.textAlign = 'center'
    ctx.fillText(truncateToWidth(ctx, op.kindLabel, pillW - 10), cType.x + cType.w / 2, y + ROW_H / 2 + 1)

    // الاسم / الطرف
    const nameText = op.personName?.trim() || op.accountName || '—'
    ctx.fillStyle = '#0f172a'
    ctx.font = `700 16px ${fontStack}`
    ctx.textAlign = 'right'
    ctx.fillText(truncateToWidth(ctx, nameText, cName.w - 22), cName.x + cName.w - 12, y + ROW_H / 2 + 1)

    // العملية / البيان
    const descMain = op.description?.trim() || op.kindLabel
    const descSub = op.note?.trim() || (!options.accountName && op.accountName ? op.accountName : '')
    ctx.fillStyle = '#0f172a'
    ctx.font = `700 16px ${fontStack}`
    ctx.textAlign = 'right'
    ctx.fillText(truncateToWidth(ctx, descMain, cDesc.w - 22), cDesc.x + cDesc.w - 12, y + (descSub ? ROW_H / 2 - 8 : ROW_H / 2 + 1))
    if (descSub) {
      ctx.fillStyle = '#64748b'
      ctx.font = `600 13px ${fontStack}`
      ctx.fillText(truncateToWidth(ctx, descSub, cDesc.w - 22), cDesc.x + cDesc.w - 12, y + ROW_H / 2 + 13)
    }

    // المبلغ
    const sign = isIn ? '+' : isOut ? '−' : ''
    ctx.fillStyle = isIn ? '#15803d' : isOut ? '#b91c1c' : '#0f172a'
    ctx.font = `800 17px ${fontStack}`
    ctx.textAlign = 'center'
    ctx.fillText(truncateToWidth(ctx, `${sign}${formatCur(op.amount, op.currency, numberFormat)}`, cAmount.w - 14), cAmount.x + cAmount.w / 2, y + ROW_H / 2 + 1)

    y += ROW_H
  }

  // Table totals footer row
  const TOTAL_ROW_H = 54
  if (y + TOTAL_ROW_H + 30 > BOTTOM_SAFE_Y) {
    current = createPageCanvas()
    canvasPages.push(current)
    ctx = current.ctx
    y = drawHeaderBanner(ctx, true)
  }
  ctx.fillStyle = palette.soft
  ctx.strokeStyle = palette.primary
  ctx.lineWidth = 1.6
  ctx.fillRect(MARGIN, y, CONTENT_W, TOTAL_ROW_H)
  ctx.strokeRect(MARGIN, y, CONTENT_W, TOTAL_ROW_H)

  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillStyle = palette.dark
  ctx.font = `800 17px ${fontStack}`
  ctx.fillText(
    `الإجمالي (${formatNum(sortedOps.length, numberFormat)} عملية) · حجم التعامل: ${formatCur(grossTotal, currency, numberFormat)}`,
    PAGE_W - MARGIN - 18,
    y + TOTAL_ROW_H / 2 + 1,
  )
  ctx.textAlign = 'left'
  ctx.fillStyle = palette.primary
  ctx.font = `800 18px ${fontStack}`
  const finalLabel = hasOpening ? `الختامي: ${formatCur(closingBalance, currency, numberFormat)}` : `الصافي: ${formatCur(netMovement, currency, numberFormat)}`
  ctx.fillText(finalLabel, MARGIN + 18, y + TOTAL_ROW_H / 2 + 1)
  y += TOTAL_ROW_H + 18

  // Optional amount in words
  const wordsTarget = Math.abs(hasOpening ? closingBalance : netMovement)
  const amountWords = amountToArabicWords(wordsTarget, currency)
  const noteLines = options.notes?.trim() ? wrapTextLines(ctx, `ملاحظات: ${options.notes.trim()}`, CONTENT_W - 40) : []
  const extraH = (amountWords ? 46 : 0) + (noteLines.length ? noteLines.length * 28 + 30 : 0) + (options.signature || stampImg ? 120 : 0)

  if (y + extraH > BOTTOM_SAFE_Y) {
    current = createPageCanvas()
    canvasPages.push(current)
    ctx = current.ctx
    y = drawHeaderBanner(ctx, true)
  }

  if (amountWords) {
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#334155'
    ctx.font = `700 16px ${fontStack}`
    ctx.fillText(truncateToWidth(ctx, `الصافي كتابةً: ${amountWords}`, CONTENT_W - 10), PAGE_W - MARGIN, y + 18)
    y += 42
  }

  if (noteLines.length) {
    const nh = noteLines.length * 28 + 26
    ctx.fillStyle = palette.tint
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.4
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, nh, 12)
    ctx.fill()
    ctx.stroke()
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#334155'
    ctx.font = `600 17px ${fontStack}`
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, PAGE_W - MARGIN - 18, y + 14 + idx * 28)
    })
    y += nh + 18
  }

  if (options.signature || stampImg) {
    if (options.signature) {
      ctx.fillStyle = '#64748b'
      ctx.font = `700 15px ${fontStack}`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText('التوقيع والاعتماد', PAGE_W - MARGIN, y + 22)
      ctx.fillStyle = '#0f172a'
      ctx.font = `800 21px ${fontStack}`
      ctx.fillText(options.signature, PAGE_W - MARGIN, y + 58)
      ctx.strokeStyle = palette.border
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(PAGE_W - MARGIN - 220, y + 82)
      ctx.lineTo(PAGE_W - MARGIN, y + 82)
      ctx.stroke()
    }
    if (stampImg) {
      ctx.drawImage(stampImg, MARGIN, y, 118, 118)
    }
  }

  // Stamp footers with accurate total page count and encode JPEGs
  const totalPages = canvasPages.length
  const pages: PdfJpegPage[] = canvasPages.map((pg, idx) => {
    const fCtx = pg.ctx
    const footerY = PAGE_H - 76
    fCtx.strokeStyle = palette.border
    fCtx.lineWidth = 1.5
    fCtx.beginPath()
    fCtx.moveTo(MARGIN, footerY)
    fCtx.lineTo(PAGE_W - MARGIN, footerY)
    fCtx.stroke()

    fCtx.direction = 'rtl'
    fCtx.textBaseline = 'middle'
    fCtx.fillStyle = '#334155'
    fCtx.font = `800 17px ${fontStack}`
    fCtx.textAlign = 'right'
    fCtx.fillText(`صادر من تطبيق سند · ${ownerName || refCode}`, PAGE_W - MARGIN, footerY + 30)

    fCtx.fillStyle = '#64748b'
    fCtx.font = `700 16px ${fontStack}`
    fCtx.textAlign = 'left'
    fCtx.fillText(
      `صفحة ${formatNum(idx + 1, numberFormat)} من ${formatNum(totalPages, numberFormat)} · ${refCode}`,
      MARGIN,
      footerY + 30,
    )

    const jpegDataUrl = pg.canvas.toDataURL('image/jpeg', 0.93)
    return { data: dataUrlToUint8Array(jpegDataUrl), width: PAGE_W, height: PAGE_H }
  })

  const pdfBytes = buildPdfFromJpegPages(pages)
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' })
  const rawSlug = (options.accountName || options.partyName || (isFullRange ? 'full-account' : 'statement'))
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  const dateSlug = isFullRange ? 'all' : `${options.dateFrom || 'start'}_${options.dateTo || 'now'}`
  const filename = `sind-${rawSlug || 'report'}-${dateSlug}.pdf`

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('تعذر تجهيز مستند PDF للحفظ.'))
    }
    reader.onerror = () => reject(new Error('تعذرت قراءة مستند PDF.'))
    reader.readAsDataURL(blob)
  })

  const documentFile: DocumentFile = {
    id: newId(),
    name: filename,
    type: 'application/pdf',
    size: blob.size,
    dataUrl,
    addedAt: new Date().toISOString(),
    note: `${docTitle} · ${sortedOps.length} عملية · ${formatCur(hasOpening ? closingBalance : netMovement, currency, numberFormat)}`,
  }

  return { blob, filename, documentFile }
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    window.setTimeout(() => {
      anchor.remove()
    }, 300)
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 60_000)
  }
}
