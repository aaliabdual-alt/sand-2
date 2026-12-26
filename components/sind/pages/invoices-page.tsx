'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  CalendarDays, CalendarRange, CheckCircle2, Clock3, Download, FileDown, FileSpreadsheet,
  FileText, FolderUp, MessageCircle, Paperclip, Pencil, Phone, Plus, Printer, Search, Share2, Trash2, Upload,
} from 'lucide-react'
import type {
  Attachment, DocumentFile, Invoice, InvoiceAccent, InvoiceDocumentType,
  InvoiceLine, Transaction, VaultData,
} from '@/lib/sind/types'
import {
  accountCurrencies, amountToArabicWords, formatDate, formatFileSize,
  formatMoney, invoiceTotals, newId, normalizeArabicText, roundMoney,
} from '@/lib/sind/calculations'
import { downloadAttachment, exportExcel, fileToAttachment, localToday, printDocument } from '@/lib/sind/browser'
import { renderInvoicePdf, triggerBlobDownload } from '@/lib/sind/invoice-pdf'
import { buildTelUrl, buildWhatsAppUrl } from '@/lib/sind/phone'
import { DateRangeInvoiceModal } from '../date-range-invoice-modal'
import { PersonPicker } from '../person-picker'
import { AmountWordsHint, BrandMark, Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel, StatusBadge } from '../ui'

const documentTypeLabels: Record<InvoiceDocumentType, string> = {
  sales: 'فاتورة مبيعات',
  purchase: 'فاتورة مشتريات',
  receipt: 'سند قبض',
  payment: 'سند صرف',
}

const invoiceAccentOptions: { value: InvoiceAccent; label: string; color: string }[] = [
  { value: 'green', label: 'أخضر زمردي', color: '#145c45' },
  { value: 'blue', label: 'أزرق ملكي', color: '#1d4ed8' },
  { value: 'teal', label: 'فيروزي', color: '#0f766e' },
  { value: 'violet', label: 'بنفسجي', color: '#6d28d9' },
  { value: 'amber', label: 'كهرماني ذهبي', color: '#b45309' },
  { value: 'rose', label: 'وردي قرمزي', color: '#be123c' },
]

export function InvoicesPage({
  data,
  onSave,
  onMarkPaid,
  onDelete,
  onSaveDocument,
  onNotify,
  createRequestId,
  onCreateRequestHandled,
}: {
  data: VaultData
  onSave: (invoice: Invoice, editId?: string) => Promise<void>
  onMarkPaid: (invoice: Invoice, transaction: Transaction) => Promise<void>
  onDelete: (invoiceId: string) => Promise<void>
  onSaveDocument?: (file: DocumentFile) => Promise<void>
  onNotify?: (message: string) => void
  createRequestId: number
  onCreateRequestHandled: (id: number) => void
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | Invoice['status']>('all')
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | InvoiceDocumentType>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Invoice | null>(null)
  const [selected, setSelected] = useState<Invoice | null>(null)
  const [previewAccent, setPreviewAccent] = useState<InvoiceAccent | undefined>(undefined)
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [error, setError] = useState('')
  const [documentType, setDocumentType] = useState<InvoiceDocumentType>('sales')
  const [customer, setCustomer] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerPersonId, setCustomerPersonId] = useState('')
  const [accountId, setAccountId] = useState(data.accounts.find((account) => !account.archived)?.id ?? '')
  const [invoiceCurrency, setInvoiceCurrency] = useState(data.accounts.find((account) => !account.archived)?.currency ?? data.settings.defaultCurrency)
  const [invoiceAccent, setInvoiceAccent] = useState<InvoiceAccent>(data.settings.invoiceAccent ?? 'green')
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | string>('ALL')
  const [date, setDate] = useState(localToday())
  const [time, setTime] = useState(localTime())
  const [dateFromFilter, setDateFromFilter] = useState('')
  const [dateToFilter, setDateToFilter] = useState('')
  const [rangeExportOpen, setRangeExportOpen] = useState(false)
  const [lines, setLines] = useState<InvoiceLine[]>([{ id: newId(), description: '', quantity: 1, unitPrice: 0 }])
  const [discount, setDiscount] = useState('0')
  const [taxRate, setTaxRate] = useState('0')
  const [notes, setNotes] = useState('')
  const [signature, setSignature] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null)
  const vaultUploadRef = useRef<HTMLInputElement>(null)
  const formAttachRef = useRef<HTMLInputElement>(null)

  const activeAccounts = data.accounts.filter((account) => !account.archived).sort((a, b) => a.order - b.order)
  const availableCurrencies = Array.from(new Set([
    data.settings.defaultCurrency,
    ...data.invoices.map((invoice) => invoice.currency ?? data.settings.defaultCurrency),
    ...data.accounts.flatMap(accountCurrencies),
  ]))
  const selectedAccount = activeAccounts.find((account) => account.id === accountId) ?? activeAccounts[0]

  const invoices = useMemo(() => {
    const term = normalizeArabicText(search)
    return data.invoices.filter((invoice) => {
      const docType = invoice.documentType ?? 'sales'
      const invCurr = invoice.currency ?? data.settings.defaultCurrency
      return (currencyFilter === 'ALL' || invCurr === currencyFilter) &&
        (filter === 'all' || invoice.status === filter) &&
        (docTypeFilter === 'all' || docType === docTypeFilter) &&
        (!dateFromFilter || invoice.date >= dateFromFilter) &&
        (!dateToFilter || invoice.date <= dateToFilter) &&
        (!term || normalizeArabicText(`${invoice.number} ${invoice.customer} ${invoice.notes} ${invoice.date} ${invoice.time ?? ''} ${documentTypeLabels[docType]}`).includes(term))
    }).sort((a, b) => `${b.date}T${b.time ?? '00:00'}${b.createdAt}`.localeCompare(`${a.date}T${a.time ?? '00:00'}${a.createdAt}`))
  }, [data.invoices, filter, docTypeFilter, search, currencyFilter, data.settings.defaultCurrency, dateFromFilter, dateToFilter])

  const invoiceGroups = useMemo(() => {
    const groups = new Map<string, Invoice[]>()
    invoices.forEach((invoice) => groups.set(invoice.date, [...(groups.get(invoice.date) ?? []), invoice]))
    return Array.from(groups, ([invoiceDate, items]) => ({ date: invoiceDate, invoices: items }))
  }, [invoices])

  const currencyBreakdown = useMemo(() => {
    const map = new Map<string, { all: number; paid: number; unpaid: number }>()
    invoices.forEach((invoice) => {
      const curr = invoice.currency ?? data.settings.defaultCurrency
      const entry = map.get(curr) ?? { all: 0, paid: 0, unpaid: 0 }
      const total = invoiceTotals(invoice).total
      entry.all = roundMoney(entry.all + total)
      if (invoice.status === 'paid') entry.paid = roundMoney(entry.paid + total)
      else entry.unpaid = roundMoney(entry.unpaid + total)
      map.set(curr, entry)
    })
    return map
  }, [invoices, data.settings.defaultCurrency])

  const displayCurrency = currencyFilter === 'ALL'
    ? (currencyBreakdown.has(data.settings.defaultCurrency)
        ? data.settings.defaultCurrency
        : (currencyBreakdown.keys().next().value ?? data.settings.defaultCurrency))
    : currencyFilter
  const totals = currencyBreakdown.get(displayCurrency) ?? { all: 0, paid: 0, unpaid: 0 }

  function resetForm(invoice?: Invoice) {
    setEditing(invoice ?? null)
    setDocumentType(invoice?.documentType ?? 'sales')
    setCustomer(invoice?.customer ?? '')
    setCustomerPhone(invoice?.customerPhone ?? (invoice?.customerPersonId ? data.people.find((p) => p.id === invoice.customerPersonId)?.phone ?? '' : ''))
    setCustomerPersonId(invoice?.customerPersonId ?? '')
    const nextAccount = activeAccounts.find((account) => account.id === invoice?.accountId) ?? activeAccounts[0]
    setAccountId(nextAccount?.id ?? '')
    const defaultCurrency = nextAccount && accountCurrencies(nextAccount).includes(currencyFilter) ? currencyFilter : nextAccount?.currency ?? data.settings.defaultCurrency
    setInvoiceCurrency(invoice?.currency && nextAccount && accountCurrencies(nextAccount).includes(invoice.currency) ? invoice.currency : defaultCurrency)
    setInvoiceAccent(invoice?.accent ?? data.settings.invoiceAccent ?? 'green')
    setDate(invoice?.date ?? localToday())
    setTime(invoice?.time ?? localTime())
    setLines(invoice ? invoice.lines.map((line) => ({ ...line })) : [{ id: newId(), description: '', quantity: 1, unitPrice: 0 }])
    setDiscount(String(invoice?.discount ?? 0))
    setTaxRate(String(invoice?.taxRate ?? 0))
    setNotes(invoice?.notes ?? '')
    setSignature(invoice?.signature ?? '')
    setAttachments(invoice?.attachments ? [...invoice.attachments] : [])
    setError('')
    setFormOpen(true)
  }

  useEffect(() => {
    if (!createRequestId) return
    resetForm()
    onCreateRequestHandled(createRequestId)
  }, [createRequestId])

  function updateLine(lineId: string, key: keyof Omit<InvoiceLine, 'id'>, value: string) {
    setLines((current) => current.map((line) => line.id === lineId ? { ...line, [key]: key === 'description' ? value : Number(value) } : line))
  }

  async function handleFormAttachmentUpload(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files
    event.target.value = ''
    if (!fileList?.length) return
    setError('')
    try {
      const uploaded: Attachment[] = []
      for (const file of Array.from(fileList)) {
        uploaded.push(await fileToAttachment(file))
      }
      setAttachments((curr) => [...curr, ...uploaded])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إرفاق الملف المحدد.')
    }
  }

  async function handleToolbarVaultUpload(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files
    event.target.value = ''
    if (!fileList?.length || !onSaveDocument) return
    setError('')
    setBusy(true)
    try {
      for (const file of Array.from(fileList)) {
        const attachment = await fileToAttachment(file)
        const docFile: DocumentFile = {
          ...attachment,
          addedAt: new Date().toISOString(),
          note: 'مستند مرفوع من قسم الفواتير والسندات',
        }
        await onSaveDocument(docFile)
      }
      onNotify?.(`تم حفظ ${fileList.length > 1 ? `${fileList.length} ملفات` : 'الملف'} في خزنة المستندات المحلية بنجاح.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر رفع المستند إلى الخزنة.')
    } finally {
      setBusy(false)
    }
  }

  async function saveInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const normalizedLines = lines.map((line) => ({ ...line, description: line.description.trim(), quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) }))
    if (normalizedLines.some((line) => !line.description || !Number.isFinite(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.unitPrice) || line.unitPrice < 0)) {
      setError('أكمل وصف كل بند وتأكد من صحة الكمية والسعر.')
      return
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('اختر وقتاً صحيحاً للمستند.')
      return
    }
    const discountValue = Number(discount)
    const taxValue = Number(taxRate)
    if (!Number.isFinite(discountValue) || discountValue < 0 || !Number.isFinite(taxValue) || taxValue < 0 || taxValue > 100) {
      setError('تحقق من قيمة الخصم ونسبة الضريبة.')
      return
    }
    const invoiceDraft = { lines: normalizedLines, discount: discountValue, taxRate: taxValue }
    if (discountValue > invoiceTotals(invoiceDraft).subtotal) { setError('الخصم لا يمكن أن يتجاوز مجموع البنود.'); return }
    const invoiceAccount = activeAccounts.find((account) => account.id === accountId)
    if (!invoiceAccount || !accountCurrencies(invoiceAccount).includes(invoiceCurrency)) { setError('اختر حساباً نشطاً يدعم عملة المستند.'); return }
    const now = new Date().toISOString()
    const prefix = data.settings.invoicePrefix || 'SND'
    const typeTag = documentType === 'purchase' ? 'PUR' : documentType === 'receipt' ? 'RCP' : documentType === 'payment' ? 'PAY' : prefix
    const invoice: Invoice = {
      id: editing?.id ?? newId(),
      number: editing?.number ?? `${typeTag}-${new Date(`${date}T12:00:00`).getFullYear()}-${String(data.settings.nextInvoiceNumber).padStart(4, '0')}`,
      documentType,
      customer: customer.trim(),
      customerPhone: customerPhone.trim() || undefined,
      accountId: invoiceAccount.id,
      currency: invoiceCurrency,
      customerPersonId: customerPersonId || undefined,
      accent: invoiceAccent,
      date,
      time,
      lines: normalizedLines,
      discount: discountValue,
      taxRate: taxValue,
      notes: notes.trim(),
      signature: signature.trim(),
      attachments,
      status: editing?.status ?? 'draft',
      history: editing
        ? [...editing.history, { id: newId(), date: now, summary: `تم تعديل ${documentTypeLabels[documentType]}.` }]
        : [{ id: newId(), date: now, summary: `تم إنشاء ${documentTypeLabels[documentType]}.` }],
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    }
    setBusy(true)
    try {
      await onSave(invoice, editing?.id)
      if (currencyFilter !== 'ALL' && currencyFilter !== invoiceCurrency) {
        setCurrencyFilter(invoiceCurrency)
      }
      setFormOpen(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ المستند.')
    } finally {
      setBusy(false)
    }
  }

  async function markPaid(invoice: Invoice) {
    if (invoice.status === 'paid') return
    const now = new Date().toISOString()
    const total = invoiceTotals(invoice).total
    const invoiceAccount = activeAccounts.find((account) => account.id === invoice.accountId && !account.archived)
    const curr = invoice.currency ?? invoiceAccount?.currency
    if (!invoiceAccount || !curr || !accountCurrencies(invoiceAccount).includes(curr)) { setError('اختر حساباً نشطاً بعملة المستند قبل التنفيذ.'); return }
    const docType = invoice.documentType ?? 'sales'
    const isOutgoing = docType === 'purchase' || docType === 'payment'
    const transaction: Transaction = {
      id: newId(),
      kind: isOutgoing ? 'expense' : 'income',
      amount: roundMoney(total),
      date: localToday(),
      time: localTime(),
      accountId: invoiceAccount.id,
      currency: curr,
      status: 'active',
      category: docType === 'purchase' ? 'مشتريات' : docType === 'payment' ? 'سند صرف' : docType === 'receipt' ? 'سند قبض' : 'مبيعات',
      description: `${isOutgoing ? 'سداد' : 'تحصيل'} ${documentTypeLabels[docType]} ${invoice.number}`,
      method: 'cash',
      personId: invoice.customerPersonId,
      personName: invoice.customer,
      invoiceId: invoice.id,
      attachments: [],
      createdAt: now,
      updatedAt: now,
    }
    setBusy(true)
    try {
      await onMarkPaid({
        ...invoice,
        status: 'paid',
        history: [...invoice.history, { id: newId(), date: now, summary: isOutgoing ? 'تم تسجيل سداد المستند وخصمه من الحساب.' : 'تم تسجيل تحصيل المستند وإيداعه في الحساب.' }],
        updatedAt: now,
      }, transaction)
      setSelected(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تنفيذ القيد المالي.')
    } finally {
      setBusy(false)
    }
  }

  async function setIssued(invoice: Invoice) {
    const now = new Date().toISOString()
    setBusy(true)
    try { await onSave({ ...invoice, status: 'issued', history: [...invoice.history, { id: newId(), date: now, summary: 'تم اعتماد المستند.' }], updatedAt: now }, invoice.id); setSelected(null) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر اعتماد المستند.') } finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setBusy(true)
    try { await onDelete(deleteTarget.id); setDeleteTarget(null) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حذف المسودة.') } finally { setBusy(false) }
  }

  function exportAll() {
    exportExcel(`sind-invoices-${localToday()}`, 'الفواتير والسندات', invoices.map((invoice) => ({
      'النوع': documentTypeLabels[invoice.documentType ?? 'sales'],
      'الرقم': invoice.number,
      'التاريخ': invoice.date,
      'الوقت': invoice.time ?? '',
      'الطرف / العميل': invoice.customer,
      'عدد البنود': invoice.lines.length,
      'قبل الخصم والضريبة': invoiceTotals(invoice).subtotal,
      'الخصم': invoice.discount,
      'الضريبة %': invoice.taxRate,
      'الإجمالي': invoiceTotals(invoice).total,
      'العملة': invoice.currency ?? data.settings.defaultCurrency,
      'الحالة': invoice.status === 'paid' ? 'مكتمل/مدفوع' : invoice.status === 'issued' ? 'معتمد' : 'مسودة',
    })))
  }

  function exportSingleInvoiceExcel(invoice: Invoice) {
    const curr = invoice.currency ?? data.settings.defaultCurrency
    const invTotals = invoiceTotals(invoice)
    const rows = invoice.lines.map((line, index) => ({
      'م': index + 1,
      'البيان / الصنف': line.description,
      'الكمية': line.quantity,
      'سعر الوحدة': line.unitPrice,
      'الإجمالي': roundMoney(line.quantity * line.unitPrice),
      'العملة': curr,
    }))
    rows.push(
      { 'م': '' as unknown as number, 'البيان / الصنف': 'المجموع قبل الخصم والضريبة', 'الكمية': '' as unknown as number, 'سعر الوحدة': '' as unknown as number, 'الإجمالي': invTotals.subtotal, 'العملة': curr },
      { 'م': '' as unknown as number, 'البيان / الصنف': 'الخصم', 'الكمية': '' as unknown as number, 'سعر الوحدة': '' as unknown as number, 'الإجمالي': invoice.discount, 'العملة': curr },
      { 'م': '' as unknown as number, 'البيان / الصنف': `الضريبة (${invoice.taxRate}%)`, 'الكمية': '' as unknown as number, 'سعر الوحدة': '' as unknown as number, 'الإجمالي': invTotals.tax, 'العملة': curr },
      { 'م': '' as unknown as number, 'البيان / الصنف': 'الإجمالي الصافي', 'الكمية': '' as unknown as number, 'سعر الوحدة': '' as unknown as number, 'الإجمالي': invTotals.total, 'العملة': curr },
    )
    exportExcel(`sind-invoice-${invoice.number}`, invoice.number, rows)
  }

  async function downloadColoredPdf(invoice: Invoice) {
    setError('')
    setPdfBusy(true)
    try {
      const { blob, filename } = await renderInvoicePdf(data, invoice, previewAccent ?? invoice.accent ?? data.settings.invoiceAccent)
      triggerBlobDownload(blob, filename)
      onNotify?.(`تم تنزيل ملف PDF الملون (${filename}).`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إنشاء وتنزيل ملف PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  async function savePdfToVault(invoice: Invoice) {
    if (!onSaveDocument) return
    setError('')
    setPdfBusy(true)
    try {
      const { documentFile } = await renderInvoicePdf(data, invoice, previewAccent ?? invoice.accent ?? data.settings.invoiceAccent)
      await onSaveDocument(documentFile)
      onNotify?.(`تم حفظ نسخة PDF ملونة (${documentFile.name}) في قسم المستندات بنجاح.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ نسخة PDF في المستندات.')
    } finally {
      setPdfBusy(false)
    }
  }

  function getInvoicePhone(invoice: Invoice) {
    return invoice.customerPhone?.trim() || (invoice.customerPersonId ? data.people.find((p) => p.id === invoice.customerPersonId)?.phone?.trim() ?? '' : '')
  }

  function buildInvoiceShareText(invoice: Invoice) {
    const curr = invoice.currency ?? data.settings.defaultCurrency
    const total = formatMoney(invoiceTotals(invoice).total, curr, data.settings.numberFormat)
    const invoiceDateTime = formatDate(`${invoice.date}T${invoice.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)
    const label = documentTypeLabels[invoice.documentType ?? 'sales']
    const statusLabel = invoice.status === 'paid' ? 'مدفوع/مكتمل' : invoice.status === 'issued' ? 'معتمد' : 'مسودة'
    return `${label} رقم ${invoice.number}\nالطرف: ${invoice.customer}\nالتاريخ: ${invoiceDateTime}\nالحالة: ${statusLabel}\nالإجمالي: ${total}`
  }

  async function shareInvoice(invoice: Invoice) {
    const label = documentTypeLabels[invoice.documentType ?? 'sales']
    const text = buildInvoiceShareText(invoice)
    setPdfBusy(true)
    try {
      const { blob, filename } = await renderInvoicePdf(data, invoice, previewAccent ?? invoice.accent ?? data.settings.invoiceAccent)
      const pdfFile = typeof File !== 'undefined' ? new File([blob], filename, { type: 'application/pdf' }) : null
      if (pdfFile && navigator.share && (!navigator.canShare || navigator.canShare({ files: [pdfFile] }))) {
        await navigator.share({ title: `${label} ${invoice.number}`, text, files: [pdfFile] })
      } else if (navigator.share) {
        await navigator.share({ title: `${label} ${invoice.number}`, text })
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text)
        onNotify?.('تم نسخ ملخص المستند إلى الحافظة.')
      } else {
        setError('المشاركة غير مدعومة في هذا المتصفح.')
      }
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === 'AbortError')) setError('تعذرت مشاركة المستند.')
    } finally {
      setPdfBusy(false)
    }
  }

  function openPreview(invoice: Invoice) {
    setError('')
    setPreviewAccent(invoice.accent ?? data.settings.invoiceAccent)
    setSelected(invoice)
  }

  async function applyPreviewColor(invoice: Invoice, nextAccent: InvoiceAccent) {
    setPreviewAccent(nextAccent)
    if (invoice.status === 'paid') return
    try {
      const updated: Invoice = { ...invoice, accent: nextAccent, updatedAt: new Date().toISOString() }
      await onSave(updated, invoice.id)
      setSelected(updated)
    } catch {
      // Keep local preview accent even if status restriction applies
    }
  }

  return (
    <div className="page-content">
      <PageHeading
        eyebrow="مستنداتك المالية"
        title="الفواتير والسندات"
        description="أنشئ فواتير منظمة وملونة بجداول احترافية، مع تنزيل PDF ملون وحفظها في الخزنة والطباعة."
        action={
          <div className="heading-actions">
            {onSaveDocument && (
              <>
                <input
                  ref={vaultUploadRef}
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleToolbarVaultUpload}
                />
                <Button variant="outline" onClick={() => vaultUploadRef.current?.click()} disabled={busy}>
                  <Upload size={16} /> رفع ملف / PDF
                </Button>
              </>
            )}
            <Button variant="secondary" onClick={() => setRangeExportOpen(true)}>
              <CalendarRange size={16} /> فاتورة بين تاريخين
            </Button>
            <Button variant="outline" onClick={exportAll} disabled={!invoices.length}><Download size={16} /> Excel</Button>
            <Button onClick={() => resetForm()}><Plus size={17} /> مستند جديد</Button>
          </div>
        }
      />

      <section className="stats-grid stats-grid-three">
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-net"><FileText size={17} /></span><span><small>إجمالي المستندات · {displayCurrency}</small><strong>{formatMoney(totals.all, displayCurrency, data.settings.numberFormat)}</strong></span></div>
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-in"><CheckCircle2 size={17} /></span><span><small>المسددة / المحصلة</small><strong>{formatMoney(totals.paid, displayCurrency, data.settings.numberFormat)}</strong></span></div>
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-out"><Clock3 size={17} /></span><span><small>غير المسددة</small><strong>{formatMoney(totals.unpaid, displayCurrency, data.settings.numberFormat)}</strong></span></div>
      </section>

      {currencyFilter === 'ALL' && currencyBreakdown.size > 1 && (
        <section className="balance-currency-strip" aria-label="إجمالي المستندات حسب العملة">
          <div className="balance-currency-copy">
            <strong>مبالغ المستندات بكل العملات</strong>
          </div>
          <div className="balance-currency-values">
            {Array.from(currencyBreakdown.entries()).map(([currency, sums]) => (
              <div key={currency}>
                <small>{currency} · {sums.unpaid > 0 ? `متبقي ${formatMoney(sums.unpaid, currency, data.settings.numberFormat)}` : 'مسددة بالكامل'}</small>
                <strong>{formatMoney(sums.all, currency, data.settings.numberFormat)}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <Panel className="invoice-panel">
        {error && !formOpen && !selected && !deleteTarget && <div className="form-error" role="alert">{error}</div>}
        <div className="table-toolbar invoice-toolbar">
          <div className="filter-pills" role="group" aria-label="تصفية حالة المستندات">
            {([['all', 'الكل'], ['draft', 'مسودة'], ['issued', 'معتمد'], ['paid', 'مكتمل']] as const).map(([value, label]) => (
              <button key={value} type="button" className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setFilter(value)}>{label}</button>
            ))}
          </div>
          <label className="invoice-currency-filter">
            <span>النوع</span>
            <select className="form-input" value={docTypeFilter} onChange={(event) => setDocTypeFilter(event.target.value as typeof docTypeFilter)}>
              <option value="all">جميع الأنواع</option>
              {Object.entries(documentTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="invoice-date-filter">
            <span><CalendarDays size={14} /> من</span>
            <input className="form-input numeric-input" type="date" value={dateFromFilter} onChange={(event) => setDateFromFilter(event.target.value)} />
          </label>
          <label className="invoice-date-filter">
            <span>إلى</span>
            <input className="form-input numeric-input" type="date" value={dateToFilter} onChange={(event) => setDateToFilter(event.target.value)} />
          </label>
          {(dateFromFilter || dateToFilter) && (
            <button className="text-button invoice-clear-date" type="button" onClick={() => { setDateFromFilter(''); setDateToFilter('') }}>مسح التاريخ</button>
          )}
          <label className="invoice-currency-filter">
            <span>العملة</span>
            <select className="form-input" value={currencyFilter} onChange={(event) => setCurrencyFilter(event.target.value)}>
              <option value="ALL">جميع العملات</option>
              {availableCurrencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
            </select>
          </label>
          <div className="inline-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث برقم المستند أو الطرف..." aria-label="البحث في الفواتير والسندات" /></div>
        </div>

        {invoices.length === 0 ? (
          <EmptyState
            title={search || filter !== 'all' || docTypeFilter !== 'all' || dateFromFilter || dateToFilter ? 'لا توجد مستندات مطابقة' : 'لا توجد فواتير أو سندات بعد'}
            description={search || filter !== 'all' || docTypeFilter !== 'all' || dateFromFilter || dateToFilter ? 'غيّر نطاق التواريخ أو الفلتر أو عبارة البحث.' : 'أنشئ فاتورة مبيعات أو مشتريات، أو صدّر فاتورة للعمليات بين تاريخين بصيغة PDF ملون فوراً.'}
            action={!search && filter === 'all' && docTypeFilter === 'all' && !dateFromFilter && !dateToFilter ? <Button onClick={() => resetForm()}><Plus size={16} /> إنشاء مستند</Button> : undefined}
          />
        ) : (
          <div className="invoice-schedule">
            {invoiceGroups.map((group) => (
              <section className="invoice-day-group" key={group.date} aria-labelledby={`invoice-day-${group.date}`}>
                <header className="invoice-day-heading">
                  <span className="invoice-day-icon"><CalendarDays size={17} /></span>
                  <div>
                    <h2 id={`invoice-day-${group.date}`}>{formatDate(group.date, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }, data.settings.dateFormat)}</h2>
                    <small>{group.invoices.length} مستندات في هذا اليوم</small>
                  </div>
                </header>
                <ol className="invoice-schedule-list">
                  {group.invoices.map((invoice) => {
                    const docType = invoice.documentType ?? 'sales'
                    return (
                      <li className={`invoice-schedule-card invoice-schedule-${invoice.status}`} key={invoice.id}>
                        <button className="invoice-schedule-main" type="button" onClick={() => openPreview(invoice)} aria-label={`عرض المستند ${invoice.number}`}>
                          <span className="invoice-schedule-time"><Clock3 size={14} /><time dir="ltr">{invoice.time ?? '12:00'}</time></span>
                          <span className="invoice-schedule-copy">
                            <strong>{invoice.customer}</strong>
                            <small><span>{documentTypeLabels[docType]}</span><span>·</span><span dir="ltr">{invoice.number}</span><span>·</span><span>{invoice.lines.length} بنود</span></small>
                          </span>
                          <strong className="invoice-schedule-total">{formatMoney(invoiceTotals(invoice).total, invoice.currency ?? data.settings.defaultCurrency, data.settings.numberFormat)}</strong>
                          <StatusBadge tone={invoice.status === 'paid' ? 'success' : invoice.status === 'issued' ? 'info' : 'neutral'}>
                            {invoice.status === 'paid' ? 'مكتمل' : invoice.status === 'issued' ? 'معتمد' : 'مسودة'}
                          </StatusBadge>
                        </button>
                        <div className="invoice-schedule-actions">
                          <a
                            className="icon-button invoice-wa-icon"
                            href={buildWhatsAppUrl(getInvoicePhone(invoice), buildInvoiceShareText(invoice))}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`مشاركة ${invoice.number} عبر واتساب`}
                            title="إرسال عبر واتساب"
                          >
                            <MessageCircle size={15} />
                          </a>
                          <IconButton label={`تنزيل PDF ${invoice.number}`} onClick={() => void downloadColoredPdf(invoice)} disabled={pdfBusy}><FileDown size={16} /></IconButton>
                          <IconButton label={`عرض المستند ${invoice.number}`} onClick={() => openPreview(invoice)}><FileText size={16} /></IconButton>
                          {invoice.status !== 'paid' && <IconButton label={`تعديل المستند ${invoice.number}`} onClick={() => resetForm(invoice)}><Pencil size={15} /></IconButton>}
                          {invoice.status === 'draft' && <IconButton label={`حذف مسودة ${invoice.number}`} onClick={() => setDeleteTarget(invoice)}><Trash2 size={15} /></IconButton>}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}
      </Panel>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `تعديل ${editing.number}` : 'إنشاء مستند مالي'} wide>
        <form className="form-stack invoice-form" onSubmit={saveInvoice}>
          <div className="form-grid-two">
            <Field label="نوع المستند">
              <select className="form-input" value={documentType} onChange={(event) => setDocumentType(event.target.value as InvoiceDocumentType)}>
                {Object.entries(documentTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="الطرف / العميل أو المورد" hint="تظهر الاقتراحات الذكية أثناء الكتابة.">
              <PersonPicker
                data={data}
                value={customer}
                selectedPersonId={customerPersonId}
                required
                placeholder="اسم العميل أو المورد أو الجهة"
                onChange={({ name, personId }) => {
                  setCustomer(name)
                  setCustomerPersonId(personId ?? '')
                  if (personId) {
                    const matchedPhone = data.people.find((p) => p.id === personId)?.phone ?? ''
                    if (matchedPhone) setCustomerPhone(matchedPhone)
                  }
                }}
              />
            </Field>
          </div>

          <Field label="رقم هاتف العميل / الطرف (اختياري)" hint="يُستخدم للمشاركة السريعة عبر واتساب أو الاتصال المباشر.">
            <input
              className="form-input numeric-input"
              type="tel"
              dir="ltr"
              value={customerPhone}
              onChange={(event) => setCustomerPhone(event.target.value)}
              placeholder="مثال: 773562476"
              maxLength={24}
            />
          </Field>

          <div className="form-grid-two">
            <Field label={documentType === 'purchase' || documentType === 'payment' ? 'حساب الدفع' : 'حساب التحصيل'}>
              <select
                className="form-input"
                value={accountId}
                onChange={(event) => {
                  const nextAccount = activeAccounts.find((account) => account.id === event.target.value)
                  setAccountId(event.target.value)
                  setInvoiceCurrency(nextAccount && accountCurrencies(nextAccount).includes(invoiceCurrency) ? invoiceCurrency : nextAccount?.currency ?? data.settings.defaultCurrency)
                }}
                required
              >
                {activeAccounts.map((account) => <option value={account.id} key={account.id}>{account.name} · {accountCurrencies(account).join(' / ')}</option>)}
              </select>
            </Field>
            <Field label="عملة المستند">
              <select className="form-input" value={invoiceCurrency} onChange={(event) => setInvoiceCurrency(event.target.value)} required>
                {(selectedAccount ? accountCurrencies(selectedAccount) : []).map((currency) => <option key={currency} value={currency}>{currency}</option>)}
              </select>
            </Field>
          </div>

          <div className="form-grid-two">
            <Field label="تاريخ المستند"><input className="form-input numeric-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
            <Field label="وقت المستند"><input className="form-input numeric-input" type="time" dir="ltr" value={time} onChange={(event) => setTime(event.target.value)} required /></Field>
          </div>

          <Field label="لون تصميم الفاتورة والـ PDF">
            <div className="invoice-accent-picker">
              {invoiceAccentOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`invoice-accent-chip ${invoiceAccent === option.value ? 'invoice-accent-chip-active' : ''}`}
                  onClick={() => setInvoiceAccent(option.value)}
                >
                  <span className="invoice-accent-swatch" style={{ background: option.color }} />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          </Field>

          <div className="invoice-lines-editor">
            <div className="invoice-lines-head"><strong>تفاصيل الأصناف والبنود</strong><span>{lines.length} بنود</span></div>
            {lines.map((line, index) => (
              <div className="invoice-line-edit" key={line.id}>
                <span className="invoice-line-index">{String(index + 1).padStart(2, '0')}</span>
                <Field label="وصف البند"><input className="form-input" value={line.description} onChange={(event) => updateLine(line.id, 'description', event.target.value)} placeholder="اسم الخدمة أو الصنف" required maxLength={120} /></Field>
                <Field label="الكمية"><input className="form-input" type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => updateLine(line.id, 'quantity', event.target.value)} required /></Field>
                <Field label="سعر الوحدة"><input className="form-input" type="number" min="0" step="0.01" inputMode="decimal" value={line.unitPrice} onChange={(event) => updateLine(line.id, 'unitPrice', event.target.value)} required /><AmountWordsHint value={line.unitPrice} currency={invoiceCurrency} /></Field>
                <strong className="invoice-line-total">{formatMoney(line.quantity * line.unitPrice, invoiceCurrency, data.settings.numberFormat)}</strong>
                <IconButton label={`حذف البند ${index + 1}`} onClick={() => setLines((current) => current.length > 1 ? current.filter((item) => item.id !== line.id) : current)}><Trash2 size={15} /></IconButton>
              </div>
            ))}
            <Button variant="outline" onClick={() => setLines((current) => [...current, { id: newId(), description: '', quantity: 1, unitPrice: 0 }])}><Plus size={15} /> إضافة بند</Button>
          </div>

          <div className="form-grid-two">
            <Field label="الخصم"><input className="form-input" type="number" min="0" step="0.01" inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} /><AmountWordsHint value={discount} currency={invoiceCurrency} /></Field>
            <Field label="الضريبة (%)"><input className="form-input" type="number" min="0" max="100" step="0.01" inputMode="decimal" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} /></Field>
          </div>

          <div className="invoice-total-preview">
            <div className="invoice-total-preview-row">
              <span>الإجمالي شامل الخصم والضريبة</span>
              <strong>{formatMoney(invoiceTotals({ lines, discount: Number(discount) || 0, taxRate: Number(taxRate) || 0 }).total, invoiceCurrency, data.settings.numberFormat)}</strong>
            </div>
            <AmountWordsHint value={invoiceTotals({ lines, discount: Number(discount) || 0, taxRate: Number(taxRate) || 0 }).total} currency={invoiceCurrency} />
          </div>

          <Field label="ملاحظات"><textarea className="form-input form-textarea" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="شروط الدفع أو معلومات إضافية" maxLength={500} /></Field>
          <Field label="اسم الموقّع / المستلم"><input className="form-input" value={signature} onChange={(event) => setSignature(event.target.value)} placeholder="اختياري" maxLength={80} /></Field>

          <Field label="مرفقات المستند (PDF أو صور)" hint="تُحفظ مشفّرة داخل هذا المستند دون إنترنت (حتى 5 ميجابايت لكل ملف).">
            <input
              ref={formAttachRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              style={{ display: 'none' }}
              onChange={handleFormAttachmentUpload}
            />
            <div className="invoice-attachments-box">
              <Button type="button" variant="outline" size="sm" onClick={() => formAttachRef.current?.click()}>
                <Paperclip size={15} /> إرفاق / رفع PDF أو صورة
              </Button>
              {attachments.map((att) => (
                <div className="attachment-chip" key={att.id}>
                  <FileText size={15} />
                  <span>{att.name} ({formatFileSize(att.size)})</span>
                  <button type="button" onClick={() => setAttachments((curr) => curr.filter((item) => item.id !== att.id))}>إزالة</button>
                </div>
              ))}
            </div>
          </Field>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions"><Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button><Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'حفظ كمسودة'}</Button></div>
        </form>
      </Modal>

      <Modal open={!!selected} onClose={() => { setSelected(null); setError('') }} title={selected ? `${documentTypeLabels[selected.documentType ?? 'sales']} ${selected.number}` : 'المستند'} wide>
        {selected && (
          <div className="invoice-detail">
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="detail-toolbar">
              <div className="detail-toolbar-meta">
                <StatusBadge tone={selected.status === 'paid' ? 'success' : selected.status === 'issued' ? 'info' : 'neutral'}>
                  {selected.status === 'paid' ? 'مكتمل' : selected.status === 'issued' ? 'معتمد' : 'مسودة'}
                </StatusBadge>
                <div className="invoice-preview-swatches" aria-label="تبديل لون الفاتورة">
                  {invoiceAccentOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`invoice-preview-swatch ${(previewAccent ?? selected.accent ?? data.settings.invoiceAccent) === option.value ? 'active' : ''}`}
                      style={{ background: option.color }}
                      title={option.label}
                      aria-label={`تلوين الفاتورة: ${option.label}`}
                      onClick={() => void applyPreviewColor(selected, option.value)}
                    />
                  ))}
                </div>
              </div>
              <div className="detail-toolbar-actions">
                <Button onClick={() => void downloadColoredPdf(selected)} disabled={pdfBusy}>
                  <FileDown size={16} /> {pdfBusy ? 'جارٍ التجهيز...' : 'تنزيل PDF ملونة'}
                </Button>
                {onSaveDocument && (
                  <Button variant="secondary" onClick={() => void savePdfToVault(selected)} disabled={pdfBusy}>
                    <FolderUp size={16} /> حفظ في المستندات
                  </Button>
                )}
                <Button variant="outline" onClick={() => exportSingleInvoiceExcel(selected)}>
                  <FileSpreadsheet size={16} /> Excel
                </Button>
                <Button variant="outline" onClick={() => { setPrintInvoice(selected); printDocument() }}>
                  <Printer size={16} /> طباعة
                </Button>
                <a
                  className="button button-outline invoice-wa-btn"
                  href={buildWhatsAppUrl(getInvoicePhone(selected), buildInvoiceShareText(selected))}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle size={16} /> واتساب
                </a>
                {getInvoicePhone(selected) && (
                  <a className="button button-outline" href={buildTelUrl(getInvoicePhone(selected))}>
                    <Phone size={16} /> اتصال
                  </a>
                )}
                <Button variant="outline" onClick={() => void shareInvoice(selected)} disabled={pdfBusy}>
                  <Share2 size={16} /> مشاركة
                </Button>
                {selected.status === 'draft' && <Button variant="outline" onClick={() => void setIssued(selected)} disabled={busy}>اعتماد</Button>}
                {selected.status !== 'paid' && (
                  <Button onClick={() => void markPaid(selected)} disabled={busy}>
                    {(selected.documentType === 'purchase' || selected.documentType === 'payment') ? 'تسجيل السداد والخصم' : 'تسجيل التحصيل'}
                  </Button>
                )}
              </div>
            </div>

            <InvoicePreview
              data={data}
              invoice={selected}
              currency={selected.currency ?? data.settings.defaultCurrency}
              numberFormat={data.settings.numberFormat}
              dateFormat={data.settings.dateFormat}
              accent={previewAccent ?? selected.accent ?? data.settings.invoiceAccent}
            />

            {(selected.attachments?.length ?? 0) > 0 && (
              <Panel title="المرفقات المرتبطة بالمستند" className="statement-ledger">
                <div className="invoice-attachments-box">
                  {selected.attachments!.map((att) => (
                    <div className="attachment-chip" key={att.id}>
                      <FileText size={15} />
                      <span>{att.name} ({formatFileSize(att.size)})</span>
                      <Button size="sm" variant="outline" onClick={() => downloadAttachment(att)}>
                        <Download size={14} /> تنزيل
                      </Button>
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            <Panel title="سجل التعديلات" className="statement-ledger">
              <div className="history-list">
                {selected.history.slice().reverse().map((entry) => (
                  <div key={entry.id}>
                    <span className="history-dot" />
                    <span><strong>{entry.summary}</strong><small>{formatDate(entry.date, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, data.settings.dateFormat)}</small></span>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        )}
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="حذف مسودة المستند">
        {deleteTarget && (
          <div className="form-stack">
            <p className="confirm-copy">سيتم حذف المسودة <strong>{deleteTarget.number}</strong> نهائياً.</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>إلغاء</Button>
              <Button variant="danger" onClick={confirmDelete} disabled={busy}>{busy ? 'جارٍ الحذف...' : 'حذف المسودة'}</Button>
            </div>
          </div>
        )}
      </Modal>

      <div className={`print-only ${printInvoice ? 'print-only-active' : ''}`} aria-hidden="true">
        {printInvoice && (
          <InvoicePrint
            data={data}
            invoice={printInvoice}
            currency={printInvoice.currency ?? data.settings.defaultCurrency}
            numberFormat={data.settings.numberFormat}
            dateFormat={data.settings.dateFormat}
            accent={previewAccent ?? printInvoice.accent ?? data.settings.invoiceAccent}
          />
        )}
      </div>

      <DateRangeInvoiceModal
        open={rangeExportOpen}
        onClose={() => setRangeExportOpen(false)}
        data={data}
        initialDateFrom={dateFromFilter || undefined}
        initialDateTo={dateToFilter || undefined}
        initialCurrency={currencyFilter !== 'ALL' ? currencyFilter : undefined}
        onSaveInvoice={(invoice) => onSave(invoice)}
        onSaveDocument={onSaveDocument}
        onNotify={onNotify}
      />
    </div>
  )
}

function localTime() {
  const date = new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

type InvoiceDocumentProps = {
  data: VaultData
  invoice: Invoice
  currency: string
  numberFormat: 'arabic' | 'latin'
  dateFormat: 'arabic' | 'latin' | 'iso'
  accent: InvoiceAccent
  mode: 'preview' | 'print'
}

function InvoicePreview({ data, invoice, currency, numberFormat, dateFormat, accent }: Omit<InvoiceDocumentProps, 'mode'>) {
  return <InvoiceDocument data={data} invoice={invoice} currency={currency} numberFormat={numberFormat} dateFormat={dateFormat} accent={accent} mode="preview" />
}

function InvoicePrint({ data, invoice, currency, numberFormat, dateFormat, accent }: Omit<InvoiceDocumentProps, 'mode'>) {
  return <InvoiceDocument data={data} invoice={invoice} currency={currency} numberFormat={numberFormat} dateFormat={dateFormat} accent={accent} mode="print" />
}

function InvoiceDocument({ data, invoice, currency, numberFormat, dateFormat, accent, mode }: InvoiceDocumentProps) {
  const totals = invoiceTotals(invoice)
  const paid = invoice.status === 'paid' ? totals.total : 0
  const remaining = roundMoney(totals.total - paid)
  const dateTime = formatDate(`${invoice.date}T${invoice.time ?? '12:00'}`, { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }, dateFormat)
  const status = invoice.status === 'paid' ? 'مكتمل / مدفوع' : invoice.status === 'issued' ? 'معتمد' : 'مسودة'
  const docType = invoice.documentType ?? 'sales'
  const title = invoice.status === 'paid' && docType === 'sales' ? 'إيصال استلام' : documentTypeLabels[docType]
  const className = mode === 'print' ? 'invoice-document print-sheet print-invoice-sheet' : 'invoice-document invoice-preview'
  const orgName = data.settings.organizationName?.trim() || data.profile.displayName.trim() || 'مؤسسة سند'
  const orgSubline = [data.settings.organizationPhone?.trim(), data.settings.organizationAddress?.trim()].filter(Boolean).join(' · ') || 'سند · SIND — نظام الحسابات والفواتير المحلي'
  const accountName = data.accounts.find((a) => a.id === invoice.accountId)?.name ?? 'الحساب الافتراضي'
  const personPhone = invoice.customerPhone?.trim() || (invoice.customerPersonId ? data.people.find((p) => p.id === invoice.customerPersonId)?.phone : undefined)
  const amountWords = amountToArabicWords(totals.total, currency)

  return (
    <article className={`${className} invoice-accent-${accent}`} dir="rtl">
      <header className="invoice-doc-banner">
        <div className="invoice-document-brand">
          {data.settings.organizationLogo ? (
            <img src={data.settings.organizationLogo} alt={orgName} className="invoice-org-logo" />
          ) : (
            <span className="invoice-sanad-badge">
              <img src="/assets/optimized/sanad-logo-navy-wide.webp" alt="سند" className="invoice-sanad-wordmark" />
            </span>
          )}
          <span>
            <strong>{orgName}</strong>
            <small>{orgSubline}</small>
          </span>
        </div>
        <div className={`invoice-document-kind invoice-document-kind-${invoice.status}`}>
          <h1>{title}</h1>
          <span>{status}</span>
        </div>
      </header>

      <div className="invoice-document-meta-grid">
        <div><span>الطرف / العميل</span><strong>{personPhone ? `${invoice.customer} (${personPhone})` : invoice.customer}</strong></div>
        <div><span>رقم المستند</span><strong dir="ltr">{invoice.number}</strong></div>
        <div><span>الحساب والعملة</span><strong>{accountName} · {currency}</strong></div>
        <div><span>التاريخ والوقت</span><strong>{dateTime}</strong></div>
      </div>

      <section className="invoice-document-highlight">
        <div className="invoice-document-highlight-top">
          <span>الإجمالي الصافي للمستند</span>
          <strong dir="ltr">{formatInvoiceMoney(totals.total, currency, numberFormat)}</strong>
        </div>
        {amountWords && <p className="invoice-document-words">المبلغ كتابةً: {amountWords}</p>}
      </section>

      <div className="invoice-document-table-wrap">
        <table className="invoice-document-table">
          <thead>
            <tr>
              <th>#</th>
              <th>البيان / الصنف</th>
              <th>الكمية</th>
              <th>سعر الوحدة</th>
              <th>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr key={line.id}>
                <td dir="ltr">{String(index + 1).padStart(2, '0')}</td>
                <td>{line.description}</td>
                <td dir="ltr">{formatInvoiceNumber(line.quantity, numberFormat)}</td>
                <td dir="ltr">{formatInvoiceNumber(line.unitPrice, numberFormat)}</td>
                <td dir="ltr">{formatInvoiceNumber(roundMoney(line.quantity * line.unitPrice), numberFormat)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="invoice-document-totals-card">
        <table className="invoice-document-totals-table">
          <tbody>
            <tr>
              <th>المجموع قبل الخصم والضريبة</th>
              <td dir="ltr">{formatInvoiceMoney(totals.subtotal, currency, numberFormat)}</td>
            </tr>
            {invoice.discount > 0 && (
              <tr>
                <th>الخصم</th>
                <td dir="ltr">−{formatInvoiceMoney(invoice.discount, currency, numberFormat)}</td>
              </tr>
            )}
            {invoice.taxRate > 0 && (
              <tr>
                <th>الضريبة ({formatInvoiceNumber(invoice.taxRate, numberFormat)}%)</th>
                <td dir="ltr">{formatInvoiceMoney(totals.tax, currency, numberFormat)}</td>
              </tr>
            )}
            <tr className="invoice-document-final-row">
              <th>الإجمالي الصافي</th>
              <td dir="ltr">{formatInvoiceMoney(totals.total, currency, numberFormat)}</td>
            </tr>
            <tr>
              <th>المبلغ المدفوع</th>
              <td dir="ltr">{formatInvoiceMoney(paid, currency, numberFormat)}</td>
            </tr>
            {remaining > 0 && (
              <tr className="invoice-document-remaining-row">
                <th>المتبقي المستحق</th>
                <td dir="ltr">{formatInvoiceMoney(remaining, currency, numberFormat)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {invoice.notes && <p className="invoice-document-note"><strong>ملاحظات:</strong> {invoice.notes}</p>}
      {(invoice.signature || data.settings.organizationStamp) && (
        <div className="invoice-signature-row">
          {invoice.signature && (
            <div className="invoice-document-signature">
              <span>التوقيع والاعتماد</span>
              <strong>{invoice.signature}</strong>
            </div>
          )}
          {data.settings.organizationStamp && <img src={data.settings.organizationStamp} alt="ختم المؤسسة" className="invoice-org-stamp" />}
        </div>
      )}
      <footer className="invoice-document-footer"><span>شكراً لتعاملكم معنا</span><small>صادر محلياً عن {orgName} · {formatDate(new Date().toISOString(), undefined, dateFormat)}</small></footer>
    </article>
  )
}

function formatInvoiceNumber(value: number, numberFormat: 'arabic' | 'latin') {
  const locale = numberFormat === 'latin' ? 'ar-YE-u-nu-latn' : 'ar-YE'
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)
}

function formatInvoiceMoney(value: number, currency: string, numberFormat: 'arabic' | 'latin') {
  return `${formatInvoiceNumber(value, numberFormat)} ${currency}`
}
