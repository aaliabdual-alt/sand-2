'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  CalendarRange, CheckSquare, FileDown, FilePlus2, FileSpreadsheet,
  FolderUp, Square,
} from 'lucide-react'
import type {
  DocumentFile, Invoice, InvoiceAccent, InvoiceDocumentType, VaultData,
} from '@/lib/sind/types'
import {
  accountCurrencies, accountOpeningBalance, formatDate, formatMoney, getDateRange,
  roundMoney,
} from '@/lib/sind/calculations'
import {
  buildDateRangeInvoice, collectOperationsInDateRange,
  type DateRangeOperationCategory,
} from '@/lib/sind/batch'
import { renderOperationsPdf, triggerBlobDownload } from '@/lib/sind/invoice-pdf'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { PersonPicker } from './person-picker'
import { AmountWordsHint, Button, EmptyState, Field, Modal, StatusBadge } from './ui'

const documentTypeLabels: Record<InvoiceDocumentType, string> = {
  sales: 'فاتورة مبيعات',
  purchase: 'فاتورة مشتريات',
  receipt: 'سند قبض',
  payment: 'سند صرف',
}

const accentOptions: { value: InvoiceAccent; label: string; color: string }[] = [
  { value: 'green', label: 'أخضر زمردي', color: '#145c45' },
  { value: 'blue', label: 'أزرق ملكي', color: '#1d4ed8' },
  { value: 'teal', label: 'فيروزي', color: '#0f766e' },
  { value: 'violet', label: 'بنفسجي', color: '#6d28d9' },
  { value: 'amber', label: 'كهرماني ذهبي', color: '#b45309' },
  { value: 'rose', label: 'وردي قرمزي', color: '#be123c' },
]

export function DateRangeInvoiceModal({
  open,
  onClose,
  data,
  initialDateFrom,
  initialDateTo,
  initialAccountId,
  initialCurrency,
  initialPersonId,
  initialPersonName,
  initialCategory = 'all',
  onSaveInvoice,
  onSaveDocument,
  onNotify,
}: {
  open: boolean
  onClose: () => void
  data: VaultData
  initialDateFrom?: string
  initialDateTo?: string
  initialAccountId?: string
  initialCurrency?: string
  initialPersonId?: string
  initialPersonName?: string
  initialCategory?: DateRangeOperationCategory
  onSaveInvoice: (invoice: Invoice) => Promise<void>
  onSaveDocument?: (file: DocumentFile) => Promise<void>
  onNotify?: (message: string) => void
}) {
  const activeAccounts = useMemo(
    () => data.accounts.filter((account) => !account.archived).sort((a, b) => a.order - b.order),
    [data.accounts],
  )
  const availableCurrencies = useMemo(
    () =>
      Array.from(
        new Set([
          data.settings.defaultCurrency,
          ...activeAccounts.flatMap(accountCurrencies),
          ...data.transactions.map((tx) => tx.currency ?? data.settings.defaultCurrency),
        ]),
      ),
    [data.settings.defaultCurrency, activeAccounts, data.transactions],
  )

  const defaultHasRange = Boolean(initialDateFrom || initialDateTo)
  const [dateFrom, setDateFrom] = useState(initialDateFrom ?? '')
  const [dateTo, setDateTo] = useState(initialDateTo ?? '')
  const [activePreset, setActivePreset] = useState<'today' | 'week' | 'month' | 'lastMonth' | 'all' | 'custom'>(
    defaultHasRange ? 'custom' : 'all',
  )
  const [accountFilter, setAccountFilter] = useState(initialAccountId ?? '')
  const [currency, setCurrency] = useState(initialCurrency ?? data.settings.defaultCurrency)
  const [categoryFilter, setCategoryFilter] = useState<DateRangeOperationCategory>(initialCategory)
  const [personName, setPersonName] = useState(initialPersonName ?? '')
  const [personId, setPersonId] = useState(initialPersonId ?? '')
  const [includeTransfers, setIncludeTransfers] = useState(!defaultHasRange)
  const [documentType, setDocumentType] = useState<InvoiceDocumentType>('sales')
  const [customerLabel, setCustomerLabel] = useState('')
  const [accent, setAccent] = useState<InvoiceAccent>(data.settings.invoiceAccent ?? 'rose')
  const [notes, setNotes] = useState('')
  const [signature, setSignature] = useState('')
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    const hasInitialRange = Boolean(initialDateFrom || initialDateTo)
    setDateFrom(initialDateFrom ?? '')
    setDateTo(initialDateTo ?? '')
    setActivePreset(hasInitialRange ? 'custom' : 'all')
    setAccountFilter(initialAccountId ?? '')
    setCurrency(initialCurrency ?? data.settings.defaultCurrency)
    setCategoryFilter(initialCategory)
    setPersonName(initialPersonName ?? '')
    setPersonId(initialPersonId ?? '')
    setIncludeTransfers(!hasInitialRange)
    setAccent(data.settings.invoiceAccent ?? 'rose')
    setExcludedIds(new Set())
    setError('')
  }, [
    open,
    initialDateFrom,
    initialDateTo,
    initialAccountId,
    initialCurrency,
    initialPersonId,
    initialPersonName,
    initialCategory,
    data.settings.defaultCurrency,
    data.settings.invoiceAccent,
  ])

  const operations = useMemo(() => {
    return collectOperationsInDateRange(data, {
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      accountId: accountFilter || undefined,
      currency,
      personId: personId || undefined,
      personQuery: !personId && personName.trim() ? personName.trim() : undefined,
      category: categoryFilter,
      includeTransfers,
    })
  }, [data, dateFrom, dateTo, accountFilter, currency, personId, personName, categoryFilter, includeTransfers])

  const selectedOperations = useMemo(
    () => operations.filter((op) => !excludedIds.has(op.id)),
    [operations, excludedIds],
  )

  const summary = useMemo(() => {
    let totalAmount = 0
    let inflows = 0
    let outflows = 0
    selectedOperations.forEach((op) => {
      totalAmount = roundMoney(totalAmount + op.amount)
      if (op.signedDelta > 0) inflows = roundMoney(inflows + op.amount)
      else if (op.signedDelta < 0) outflows = roundMoney(outflows + op.amount)
    })
    return { totalAmount, inflows, outflows }
  }, [selectedOperations])

  function applyPreset(preset: 'today' | 'week' | 'month' | 'lastMonth' | 'all') {
    const now = new Date()
    setActivePreset(preset)
    if (preset === 'all') {
      setDateFrom('')
      setDateTo('')
      setCategoryFilter('all')
      setIncludeTransfers(true)
      return
    }
    if (preset === 'today') {
      const t = localToday()
      setDateFrom(t)
      setDateTo(t)
      return
    }
    if (preset === 'week') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
      const iso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
      setDateFrom(iso)
      setDateTo(localToday())
      return
    }
    if (preset === 'month') {
      const r = getDateRange('month', now)
      setDateFrom(r.from)
      setDateTo(r.to)
      return
    }
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0)
    setDateFrom(
      `${prevStart.getFullYear()}-${String(prevStart.getMonth() + 1).padStart(2, '0')}-${String(prevStart.getDate()).padStart(2, '0')}`,
    )
    setDateTo(
      `${prevEnd.getFullYear()}-${String(prevEnd.getMonth() + 1).padStart(2, '0')}-${String(prevEnd.getDate()).padStart(2, '0')}`,
    )
  }

  function toggleRow(id: string) {
    setExcludedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function buildDraftInvoice(): Invoice {
    if (!selectedOperations.length) {
      throw new Error('اختر عملية واحدة على الأقل بين التاريخين المحددين.')
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      throw new Error('تاريخ البداية يجب أن يسبق تاريخ النهاية أو يساويه.')
    }
    const targetAccount =
      (accountFilter ? activeAccounts.find((a) => a.id === accountFilter) : undefined) ??
      activeAccounts.find((a) => accountCurrencies(a).includes(currency)) ??
      activeAccounts[0]
    if (!targetAccount) {
      throw new Error('أضف حساباً نشطاً بالعملة المحددة قبل إنشاء الفاتورة.')
    }

    const defaultCustomer =
      customerLabel.trim() ||
      personName.trim() ||
      `كشف عمليات (${dateFrom || 'البداية'} ← ${dateTo || 'الآن'})`

    return buildDateRangeInvoice(data, {
      operations: selectedOperations,
      dateFrom,
      dateTo,
      documentType,
      customer: defaultCustomer,
      customerPersonId: personId || undefined,
      accountId: targetAccount.id,
      currency,
      accent,
      notes,
      signature,
      status: 'issued',
    })
  }

  function buildOperationsPdfOptions() {
    if (!selectedOperations.length) {
      throw new Error('اختر عملية واحدة على الأقل قبل التصدير.')
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      throw new Error('تاريخ البداية يجب أن يسبق تاريخ النهاية أو يساويه.')
    }
    const matchedAccount = accountFilter ? activeAccounts.find((a) => a.id === accountFilter) : undefined
    const isFullUnfiltered = !dateFrom && !dateTo && categoryFilter === 'all' && !personName.trim()
    const openingBal = matchedAccount && isFullUnfiltered ? accountOpeningBalance(matchedAccount, currency) : undefined
    const title = customerLabel.trim()
      ? customerLabel.trim()
      : isFullUnfiltered
        ? matchedAccount
          ? `كشف حساب كامل · ${matchedAccount.name}`
          : 'كشف حساب كامل'
        : `${documentTypeLabels[documentType]} · مجدولة`

    return {
      operations: selectedOperations,
      title,
      accountName: matchedAccount?.name ?? 'جميع الحسابات',
      partyName: customerLabel.trim() || personName.trim() || data.profile.displayName.trim() || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      currency,
      accent,
      notes,
      signature,
      documentType,
      openingBalance: openingBal,
    }
  }

  async function handleDownloadPdf() {
    setError('')
    setBusy(true)
    try {
      const pdfOptions = buildOperationsPdfOptions()
      const { blob, filename } = await renderOperationsPdf(data, pdfOptions)
      triggerBlobDownload(blob, filename)
      onNotify?.(`تم تنزيل ملف PDF مجدول (${selectedOperations.length} عملية) باسم تطبيق سند.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تصدير فاتورة PDF.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSavePdfToVault() {
    if (!onSaveDocument) return
    setError('')
    setBusy(true)
    try {
      const pdfOptions = buildOperationsPdfOptions()
      const { documentFile } = await renderOperationsPdf(data, pdfOptions)
      await onSaveDocument(documentFile)
      onNotify?.(`تم حفظ ملف PDF (${documentFile.name}) في المستندات بنجاح.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ PDF في المستندات.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveAsInvoice() {
    setError('')
    setBusy(true)
    try {
      const draft = buildDraftInvoice()
      await onSaveInvoice(draft)
      onNotify?.(`تم حفظ الفاتورة ${draft.number} (${selectedOperations.length} بنود) في سجل الفواتير.`)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ الفاتورة في السجل.')
    } finally {
      setBusy(false)
    }
  }

  function handleExportExcel() {
    setError('')
    if (!selectedOperations.length) {
      setError('اختر عملية واحدة على الأقل للتصدير.')
      return
    }
    exportExcel(
      `sind-range-invoice-${dateFrom || 'all'}-to-${dateTo || localToday()}`,
      'عمليات الفترة',
      selectedOperations.map((op, idx) => ({
        'م': idx + 1,
        'التاريخ': op.date,
        'الوقت': op.time,
        'النوع': op.kindLabel,
        'الحساب': op.accountName,
        'الطرف / الشخص': op.personName ?? '',
        'البيان': op.description,
        'المبلغ': op.amount,
        'العملة': op.currency,
        'ملاحظات': op.note,
      })),
    )
    onNotify?.(`تم تصدير ${selectedOperations.length} عملية إلى Excel.`)
  }

  const allSelected = operations.length > 0 && selectedOperations.length === operations.length

  return (
    <Modal open={open} onClose={onClose} title="تصدير فاتورة حسب التاريخ (من - إلى)" wide>
      <div className="form-stack date-invoice-builder">
        <div className="date-range-presets">
          <span className="preset-label"><CalendarRange size={14} /> النطاق:</span>
          <button type="button" className={`filter-pill ${activePreset === 'all' ? 'filter-pill-active' : ''}`} onClick={() => applyPreset('all')}>الحساب كامل</button>
          <button type="button" className={`filter-pill ${activePreset === 'today' ? 'filter-pill-active' : ''}`} onClick={() => applyPreset('today')}>اليوم</button>
          <button type="button" className={`filter-pill ${activePreset === 'week' ? 'filter-pill-active' : ''}`} onClick={() => applyPreset('week')}>آخر 7 أيام</button>
          <button type="button" className={`filter-pill ${activePreset === 'month' ? 'filter-pill-active' : ''}`} onClick={() => applyPreset('month')}>هذا الشهر</button>
          <button type="button" className={`filter-pill ${activePreset === 'lastMonth' ? 'filter-pill-active' : ''}`} onClick={() => applyPreset('lastMonth')}>الشهر الماضي</button>
        </div>

        <div className="form-grid-four">
          <Field label="من تاريخ">
            <input
              className="form-input numeric-input"
              type="date"
              dir="ltr"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setActivePreset('custom') }}
            />
          </Field>
          <Field label="إلى تاريخ">
            <input
              className="form-input numeric-input"
              type="date"
              dir="ltr"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setActivePreset('custom') }}
            />
          </Field>
          <Field label="العملة">
            <select className="form-input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {availableCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="الحساب">
            <select className="form-input" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
              <option value="">جميع الحسابات</option>
              {activeAccounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
            </select>
          </Field>
        </div>

        <div className="form-grid-three">
          <Field label="تصنيف العمليات">
            <select
              className="form-input"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as DateRangeOperationCategory)}
            >
              <option value="all">جميع العمليات</option>
              <option value="income">الإيرادات والإيداعات</option>
              <option value="expense">المصروفات والسحوبات</option>
              <option value="debt">الديون والتسديدات</option>
              <option value="remittance">الحوالات</option>
              <option value="other">عمليات أخرى</option>
            </select>
          </Field>
          <Field label="تصفية بشخص محدد (اختياري)">
            <PersonPicker
              data={data}
              value={personName}
              selectedPersonId={personId}
              placeholder="الكل أو اكتب اسم الشخص..."
              onChange={({ name, personId: nextId }) => {
                setPersonName(name)
                setPersonId(nextId ?? '')
              }}
            />
          </Field>
          <Field label="نوع المستند المصدّر">
            <select className="form-input" value={documentType} onChange={(e) => setDocumentType(e.target.value as InvoiceDocumentType)}>
              {Object.entries(documentTypeLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="form-grid-two">
          <Field label="اسم الطرف / عنوان الفاتورة">
            <input
              className="form-input"
              value={customerLabel}
              onChange={(e) => setCustomerLabel(e.target.value)}
              placeholder={personName.trim() || `كشف عمليات (${dateFrom || 'البداية'} ← ${dateTo || 'الآن'})`}
              maxLength={100}
            />
          </Field>
          <Field label="التوقيع / المستلم (اختياري)">
            <input
              className="form-input"
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder="اسم المعتمد أو المحاسب"
              maxLength={80}
            />
          </Field>
        </div>

        <div className="form-grid-two">
          <Field label="لون الفاتورة والـ PDF">
            <div className="invoice-accent-picker">
              {accentOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`invoice-accent-chip ${accent === option.value ? 'invoice-accent-chip-active' : ''}`}
                  onClick={() => setAccent(option.value)}
                >
                  <span className="invoice-accent-swatch" style={{ background: option.color }} />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          </Field>
          <Field label="ملاحظات إضافية للفاتورة">
            <input
              className="form-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="تُضاف أسفل جدول الفاتورة المصدّرة"
              maxLength={300}
            />
          </Field>
        </div>

        <label className="batch-toggle-inline">
          <input
            type="checkbox"
            checked={includeTransfers}
            onChange={(e) => setIncludeTransfers(e.target.checked)}
          />
          <span>تضمين التحويلات الداخلية بين الحسابات ضمن الفاتورة</span>
        </label>

        <div className="range-invoice-preview-box">
          <div className="range-invoice-preview-head">
            <div>
              <strong>العمليات المطابقة بين التاريخين ({selectedOperations.length} من {operations.length})</strong>
              <small>يمكنك إلغاء تحديد أي صف قبل التصدير</small>
            </div>
            {operations.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (allSelected) setExcludedIds(new Set(operations.map((op) => op.id)))
                  else setExcludedIds(new Set())
                }}
              >
                {allSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                {allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
              </Button>
            )}
          </div>

          {operations.length === 0 ? (
            <EmptyState
              title="لا توجد عمليات بين هذه التواريخ"
              description="غيّر نطاق التواريخ أو العملة أو الحساب لعرض العمليات وتضمينها في الفاتورة."
            />
          ) : (
            <div className="data-table-wrap range-invoice-table-wrap">
              <table className="data-table range-invoice-table">
                <thead>
                  <tr>
                    <th style={{ width: 42 }}>اختيار</th>
                    <th>التاريخ</th>
                    <th>النوع</th>
                    <th>البيان والطرف</th>
                    <th>المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {operations.map((op) => {
                    const checked = !excludedIds.has(op.id)
                    return (
                      <tr
                        key={op.id}
                        className={!checked ? 'range-row-excluded' : ''}
                        onClick={() => toggleRow(op.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(op.id)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`تضمين ${op.description}`}
                          />
                        </td>
                        <td dir="ltr">{formatDate(op.date, undefined, data.settings.dateFormat)}</td>
                        <td>
                          <StatusBadge tone={op.signedDelta > 0 ? 'success' : op.signedDelta < 0 ? 'warning' : 'neutral'}>
                            {op.kindLabel}
                          </StatusBadge>
                        </td>
                        <td>
                          <strong>{op.description}</strong>
                          {(op.personName || op.accountName) && (
                            <small className="table-subtext">
                              {[op.personName, op.accountName].filter(Boolean).join(' · ')}
                            </small>
                          )}
                        </td>
                        <td>
                          <strong>{formatMoney(op.amount, op.currency, data.settings.numberFormat)}</strong>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="invoice-total-preview">
          <div className="invoice-total-preview-row">
            <span>إجمالي بنود الفاتورة المحددة ({selectedOperations.length})</span>
            <strong>{formatMoney(summary.totalAmount, currency, data.settings.numberFormat)}</strong>
          </div>
          <div className="range-summary-sub">
            <small>داخل: {formatMoney(summary.inflows, currency, data.settings.numberFormat)}</small>
            <small>خارج: {formatMoney(summary.outflows, currency, data.settings.numberFormat)}</small>
          </div>
          <AmountWordsHint value={summary.totalAmount} currency={currency} />
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        <div className="modal-actions modal-actions-wrap">
          <Button variant="outline" onClick={onClose}>إغلاق</Button>
          <Button variant="outline" onClick={handleExportExcel} disabled={!selectedOperations.length || busy}>
            <FileSpreadsheet size={16} /> Excel
          </Button>
          {onSaveDocument && (
            <Button variant="secondary" onClick={() => void handleSavePdfToVault()} disabled={!selectedOperations.length || busy}>
              <FolderUp size={16} /> حفظ PDF في المستندات
            </Button>
          )}
          <Button variant="outline" onClick={() => void handleSaveAsInvoice()} disabled={!selectedOperations.length || busy}>
            <FilePlus2 size={16} /> حفظ كفاتورة بالسجل
          </Button>
          <Button onClick={() => void handleDownloadPdf()} disabled={!selectedOperations.length || busy}>
            <FileDown size={16} /> {busy ? 'جارٍ التجهيز...' : 'تنزيل PDF مجدولة'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
