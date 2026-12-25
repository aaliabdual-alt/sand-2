'use client'

import { useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarRange, CheckCheck, CopyPlus,
  Download, FileDown, Layers, Pencil, Plus, RotateCcw, Save, Search,
  Trash2, Undo2,
} from 'lucide-react'
import type {
  Debt, DocumentFile, Invoice, Transaction, TransactionKind, VaultData,
} from '@/lib/sind/types'
import {
  accountCurrencies, formatDate, formatMoney, getDateRange, newId,
  normalizeArabicText, remainingDebt, roundMoney, transactionCurrency,
  transactionDelta,
} from '@/lib/sind/calculations'
import {
  BATCH_ROW_KIND_LABELS, classifyOperationCategory, collectOperationsInDateRange,
  type BatchEntryInput, type BatchRowKind, type DateRangeOperationCategory,
} from '@/lib/sind/batch'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { PersonPicker } from '../person-picker'
import { DateRangeInvoiceModal } from '../date-range-invoice-modal'
import { AmountWordsHint, Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel, StatusBadge } from '../ui'

interface DraftRow {
  localId: string
  entryType: BatchRowKind
  accountId: string
  currency: string
  amount: string
  date: string
  time: string
  dueDate: string
  category: string
  description: string
  note: string
  method: 'cash' | 'transfer' | 'credit'
  personId: string
  personName: string
}

function nowTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function defaultCategoryForType(type: BatchRowKind, data: VaultData): string {
  if (type === 'income') return data.settings.incomeCategories[0] ?? 'إيراد عام'
  if (type === 'expense') return data.settings.expenseCategories[0] ?? 'مصروف عام'
  if (type === 'debt-receivable') return 'إقراض'
  if (type === 'debt-payable') return 'اقتراض'
  return BATCH_ROW_KIND_LABELS[type]
}

function createEmptyDraftRow(
  data: VaultData,
  accountId: string,
  currency: string,
  date: string,
  entryType: BatchRowKind = 'expense',
): DraftRow {
  return {
    localId: newId(),
    entryType,
    accountId,
    currency,
    amount: '',
    date,
    time: nowTime(),
    dueDate: '',
    category: defaultCategoryForType(entryType, data),
    description: '',
    note: '',
    method: 'cash',
    personId: '',
    personName: '',
  }
}

export function BatchEntryPage({
  data,
  onBack,
  onSaveBatch,
  onUpdateTransaction,
  onDeleteTransaction,
  onReverseTransaction,
  onUpdateDebt,
  onDeleteDebt,
  onSaveInvoice,
  onSaveDocument,
  onNotify,
}: {
  data: VaultData
  onBack?: () => void
  onSaveBatch: (entries: BatchEntryInput[]) => Promise<{ savedCount: number; createdDebts: number; createdTransactions: number }>
  onUpdateTransaction: (transaction: Transaction, editId?: string) => Promise<void>
  onDeleteTransaction: (transactionId: string) => Promise<void>
  onReverseTransaction: (transactionId: string) => Promise<void>
  onUpdateDebt: (debt: Debt) => Promise<void>
  onDeleteDebt: (debtId: string) => Promise<void>
  onSaveInvoice: (invoice: Invoice) => Promise<void>
  onSaveDocument?: (file: DocumentFile) => Promise<void>
  onNotify?: (message: string) => void
}) {
  const activeAccounts = useMemo(
    () => data.accounts.filter((acc) => !acc.archived).sort((a, b) => a.order - b.order),
    [data.accounts],
  )
  const firstAcc = activeAccounts[0]
  const [defaultAccountId, setDefaultAccountId] = useState(firstAcc?.id ?? '')
  const [defaultCurrency, setDefaultCurrency] = useState(firstAcc?.currency ?? data.settings.defaultCurrency)
  const [defaultDate, setDefaultDate] = useState(localToday())
  const [rows, setRows] = useState<DraftRow[]>(() => [
    createEmptyDraftRow(data, firstAcc?.id ?? '', firstAcc?.currency ?? data.settings.defaultCurrency, localToday(), 'expense'),
    createEmptyDraftRow(data, firstAcc?.id ?? '', firstAcc?.currency ?? data.settings.defaultCurrency, localToday(), 'income'),
  ])

  const [sectionTab, setSectionTab] = useState<'both' | 'batch' | 'inventory'>('both')
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchError, setBatchError] = useState('')
  const [lastSavedNotice, setLastSavedNotice] = useState('')

  // Inventory & filter states
  const [invCategory, setInvCategory] = useState<DateRangeOperationCategory>('all')
  const [invDateFrom, setInvDateFrom] = useState('')
  const [invDateTo, setInvDateTo] = useState('')
  const [invAccountId, setInvAccountId] = useState('')
  const [invCurrency, setInvCurrency] = useState('')
  const [invSearch, setInvSearch] = useState('')
  const [invSort, setInvSort] = useState<'newest' | 'oldest' | 'highest'>('newest')

  // Edit/Delete modals inside inventory
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [txForm, setTxForm] = useState<{
    kind: TransactionKind
    accountId: string
    currency: string
    amount: string
    date: string
    time: string
    category: string
    description: string
    note: string
    method: 'cash' | 'transfer' | 'credit'
    personId: string
    personName: string
  } | null>(null)

  const [editingDebt, setEditingDebt] = useState<Debt | null>(null)
  const [debtForm, setDebtForm] = useState<{
    direction: 'receivable' | 'payable'
    accountId: string
    currency: string
    originalAmount: string
    date: string
    time: string
    dueDate: string
    personId: string
    personName: string
    note: string
  } | null>(null)

  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'tx' | 'debt'; id: string; title: string; amount: number; currency: string } | null>(null)
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState('')
  const [rangeInvoiceOpen, setRangeInvoiceOpen] = useState(false)

  const allCategoryOptions = useMemo(
    () => Array.from(new Set([...data.settings.expenseCategories, ...data.settings.incomeCategories, 'إقراض', 'اقتراض', 'رواتب', 'إيجار', 'فواتير'])),
    [data.settings.expenseCategories, data.settings.incomeCategories],
  )

  const allCurrencies = useMemo(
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

  const defaultAccount = activeAccounts.find((a) => a.id === defaultAccountId) ?? firstAcc
  const defaultAccountCurrencies = defaultAccount ? accountCurrencies(defaultAccount) : [data.settings.defaultCurrency]

  function updateRow(localId: string, patch: Partial<DraftRow>) {
    setRows((curr) => curr.map((r) => (r.localId === localId ? { ...r, ...patch } : r)))
  }

  function addRow(entryType: BatchRowKind = 'expense') {
    const accId = defaultAccount?.id ?? ''
    const curr = defaultAccount && accountCurrencies(defaultAccount).includes(defaultCurrency)
      ? defaultCurrency
      : defaultAccount?.currency ?? data.settings.defaultCurrency
    setRows((currRows) => [...currRows, createEmptyDraftRow(data, accId, curr, defaultDate, entryType)])
  }

  function addMultipleRows(count: number, entryType: BatchRowKind = 'expense') {
    const accId = defaultAccount?.id ?? ''
    const curr = defaultAccount && accountCurrencies(defaultAccount).includes(defaultCurrency)
      ? defaultCurrency
      : defaultAccount?.currency ?? data.settings.defaultCurrency
    const additions = Array.from({ length: count }, () =>
      createEmptyDraftRow(data, accId, curr, defaultDate, entryType),
    )
    setRows((currRows) => [...currRows, ...additions])
  }

  function duplicateRow(row: DraftRow) {
    const clone: DraftRow = {
      ...row,
      localId: newId(),
      amount: '',
    }
    setRows((curr) => {
      const idx = curr.findIndex((r) => r.localId === row.localId)
      const next = [...curr]
      next.splice(idx + 1, 0, clone)
      return next
    })
  }

  function applyDefaultDateToAll() {
    setRows((curr) => curr.map((r) => ({ ...r, date: defaultDate })))
  }

  function applyDefaultAccountToAll() {
    if (!defaultAccount) return
    const curr = accountCurrencies(defaultAccount).includes(defaultCurrency)
      ? defaultCurrency
      : defaultAccount.currency
    setRows((currRows) => currRows.map((r) => ({ ...r, accountId: defaultAccount.id, currency: curr })))
  }

  const batchSummary = useMemo(() => {
    const byCurrency = new Map<string, { income: number; expense: number; debtIn: number; debtOut: number; count: number }>()
    let filledCount = 0
    rows.forEach((row) => {
      const amt = Number(row.amount)
      if (!Number.isFinite(amt) || amt <= 0) return
      filledCount += 1
      const c = row.currency || defaultCurrency
      const cur = byCurrency.get(c) ?? { income: 0, expense: 0, debtIn: 0, debtOut: 0, count: 0 }
      cur.count += 1
      if (row.entryType === 'income' || row.entryType === 'remittance-in' || row.entryType === 'deposit') {
        cur.income = roundMoney(cur.income + amt)
      } else if (row.entryType === 'expense' || row.entryType === 'remittance-out' || row.entryType === 'withdrawal') {
        cur.expense = roundMoney(cur.expense + amt)
      } else if (row.entryType === 'debt-receivable') {
        cur.debtOut = roundMoney(cur.debtOut + amt)
      } else if (row.entryType === 'debt-payable') {
        cur.debtIn = roundMoney(cur.debtIn + amt)
      }
      byCurrency.set(c, cur)
    })
    return { filledCount, currencies: Array.from(byCurrency.entries()) }
  }, [rows, defaultCurrency])

  async function submitBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBatchError('')
    setLastSavedNotice('')

    // Ignore completely blank rows ONLY if user has at least 1 row with amount/description
    const nonEmptyRows = rows.filter(
      (r) => r.amount.trim() !== '' || r.description.trim() !== '' || r.personName.trim() !== '',
    )
    const targetRows = nonEmptyRows.length > 0 ? nonEmptyRows : rows

    const entries: BatchEntryInput[] = []
    for (let i = 0; i < targetRows.length; i += 1) {
      const r = targetRows[i]
      const idx = rows.findIndex((item) => item.localId === r.localId) + 1
      const amt = Number(r.amount)
      if (!Number.isFinite(amt) || amt <= 0) {
        setBatchError(`الصف رقم ${idx}: أدخل مبلغاً موجباً وصحيحاً قبل الحفظ.`)
        return
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
        setBatchError(`الصف رقم ${idx}: اختر تاريخاً صحيحاً.`)
        return
      }
      const isDebt = r.entryType === 'debt-receivable' || r.entryType === 'debt-payable'
      if (isDebt && !r.personName.trim() && !r.personId) {
        setBatchError(`الصف رقم ${idx}: أدخل اسم الشخص للدين أو اختره من القائمة.`)
        return
      }
      entries.push({
        entryType: r.entryType,
        accountId: r.accountId || defaultAccount?.id || '',
        currency: r.currency || defaultCurrency,
        amount: roundMoney(amt),
        date: r.date,
        time: r.time || '12:00',
        dueDate: isDebt ? r.dueDate : undefined,
        category: r.category.trim(),
        description: r.description.trim(),
        note: r.note.trim(),
        method: r.method,
        personId: r.personId || undefined,
        personName: r.personName.trim() || undefined,
      })
    }

    setBatchBusy(true)
    try {
      const res = await onSaveBatch(entries)
      const accId = defaultAccount?.id ?? ''
      const curr = defaultAccount && accountCurrencies(defaultAccount).includes(defaultCurrency)
        ? defaultCurrency
        : defaultAccount?.currency ?? data.settings.defaultCurrency
      setRows([createEmptyDraftRow(data, accId, curr, defaultDate, 'expense')])
      setLastSavedNotice(
        `تم حفظ ${res.savedCount} عملية بنجاح (${res.createdTransactions} حركة مالية${res.createdDebts ? ` و ${res.createdDebts} ديون` : ''}). يمكنك مواصلة التسجيل مباشرة أو مراجعة الجرد أدناه.`,
      )
    } catch (caught) {
      setBatchError(caught instanceof Error ? caught.message : 'تعذر حفظ الدفعة.')
    } finally {
      setBatchBusy(false)
    }
  }

  // Inventory query across transactions
  const inventoryItems = useMemo(() => {
    const term = normalizeArabicText(invSearch)
    const base = collectOperationsInDateRange(data, {
      dateFrom: invDateFrom || undefined,
      dateTo: invDateTo || undefined,
      accountId: invAccountId || undefined,
      currency: invCurrency || undefined,
      category: invCategory,
      includeTransfers: true,
    })

    const searched = term
      ? base.filter((op) =>
          normalizeArabicText(
            `${op.date} ${op.time} ${op.kindLabel} ${op.description} ${op.personName ?? ''} ${op.accountName} ${op.reference ?? ''} ${op.note} ${op.amount}`,
          ).includes(term),
        )
      : base

    return searched.sort((a, b) => {
      if (invSort === 'highest') return b.amount - a.amount
      const kA = `${a.date}T${a.time}${a.id}`
      const kB = `${b.date}T${b.time}${b.id}`
      return invSort === 'oldest' ? kA.localeCompare(kB) : kB.localeCompare(kA)
    })
  }, [data, invDateFrom, invDateTo, invAccountId, invCurrency, invCategory, invSearch, invSort])

  const inventoryTotals = useMemo(() => {
    const map = new Map<string, { inflows: number; outflows: number; net: number; count: number }>()
    inventoryItems.forEach((op) => {
      const entry = map.get(op.currency) ?? { inflows: 0, outflows: 0, net: 0, count: 0 }
      entry.count += 1
      if (op.signedDelta > 0) {
        entry.inflows = roundMoney(entry.inflows + op.amount)
        entry.net = roundMoney(entry.net + op.amount)
      } else if (op.signedDelta < 0) {
        entry.outflows = roundMoney(entry.outflows + op.amount)
        entry.net = roundMoney(entry.net - op.amount)
      }
      map.set(op.currency, entry)
    })
    return Array.from(map.entries())
  }, [inventoryItems])

  function applyInvPreset(preset: 'today' | 'week' | 'month' | 'all') {
    const now = new Date()
    if (preset === 'all') {
      setInvDateFrom('')
      setInvDateTo('')
      return
    }
    if (preset === 'today') {
      const t = localToday()
      setInvDateFrom(t)
      setInvDateTo(t)
      return
    }
    if (preset === 'week') {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
      setInvDateFrom(`${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`)
      setInvDateTo(localToday())
      return
    }
    const r = getDateRange('month', now)
    setInvDateFrom(r.from)
    setInvDateTo(r.to)
  }

  function openInventoryItemEdit(opId: string, debtId?: string) {
    setModalError('')
    if (debtId) {
      const debt = data.debts.find((d) => d.id === debtId)
      if (!debt) {
        setModalError('لم يتم العثور على سجل الدين المرتبط.')
        return
      }
      setEditingDebt(debt)
      setDebtForm({
        direction: debt.direction,
        accountId: debt.accountId ?? data.accounts[0]?.id ?? '',
        currency: debt.currency ?? data.settings.defaultCurrency,
        originalAmount: String(debt.originalAmount),
        date: debt.date,
        time: debt.time ?? '12:00',
        dueDate: debt.dueDate ?? '',
        personId: debt.personId ?? '',
        personName: debt.personName,
        note: debt.note ?? '',
      })
      return
    }

    const tx = data.transactions.find((t) => t.id === opId)
    if (!tx) return
    if (tx.invoiceId || tx.transferId || tx.reversalOf) {
      setModalError('هذه الحركة مرتبطة بفاتورة أو تحويل داخلي؛ عدّلها من قسم الفواتير أو الحسابات.')
      return
    }
    const acc = activeAccounts.find((a) => a.id === (tx.accountId ?? firstAcc?.id)) ?? firstAcc
    setEditingTx(tx)
    setTxForm({
      kind: tx.kind,
      accountId: acc?.id ?? '',
      currency: transactionCurrency(data, tx),
      amount: String(tx.amount),
      date: tx.date,
      time: tx.time ?? '12:00',
      category: tx.category,
      description: tx.description,
      note: tx.note ?? '',
      method: tx.method,
      personId: tx.personId ?? '',
      personName: tx.personName ?? '',
    })
  }

  async function saveInventoryTxEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingTx || !txForm) return
    setModalError('')
    const amt = Number(txForm.amount)
    if (txForm.kind !== 'note' && (!Number.isFinite(amt) || amt <= 0)) {
      setModalError('أدخل مبلغاً موجباً وصحيحاً.')
      return
    }
    setModalBusy(true)
    try {
      const updated: Transaction = {
        ...editingTx,
        kind: txForm.kind,
        accountId: txForm.accountId,
        currency: txForm.currency,
        amount: roundMoney(amt),
        date: txForm.date,
        time: txForm.time,
        category: txForm.category.trim(),
        description: txForm.description.trim(),
        note: txForm.note.trim(),
        method: txForm.method,
        personId: txForm.personId || undefined,
        personName: txForm.personName.trim() || undefined,
        updatedAt: new Date().toISOString(),
      }
      await onUpdateTransaction(updated, editingTx.id)
      setEditingTx(null)
      setTxForm(null)
    } catch (caught) {
      setModalError(caught instanceof Error ? caught.message : 'تعذر تعديل العملية.')
    } finally {
      setModalBusy(false)
    }
  }

  async function saveInventoryDebtEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingDebt || !debtForm) return
    setModalError('')
    const amt = Number(debtForm.originalAmount)
    if (!debtForm.personName.trim()) {
      setModalError('أدخل اسم الشخص.')
      return
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setModalError('أدخل مبلغاً موجباً وصحيحاً.')
      return
    }
    const resolvedPerson =
      (debtForm.personId ? data.people.find((p) => p.id === debtForm.personId) : undefined) ??
      data.people.find((p) => normalizeArabicText(p.name) === normalizeArabicText(debtForm.personName))

    setModalBusy(true)
    try {
      const nowIso = new Date().toISOString()
      await onUpdateDebt({
        ...editingDebt,
        direction: debtForm.direction,
        accountId: debtForm.accountId,
        currency: debtForm.currency,
        originalAmount: roundMoney(amt),
        date: debtForm.date,
        time: debtForm.time,
        dueDate: debtForm.dueDate,
        personId: resolvedPerson?.id,
        personName: resolvedPerson?.name ?? debtForm.personName.trim(),
        note: debtForm.note.trim(),
        updatedAt: nowIso,
        history: [
          ...editingDebt.history,
          { id: newId(), action: 'تعديل من الجرد السريع', date: nowIso, detail: `تحديث البيانات والتاريخ (${debtForm.date})` },
        ],
      })
      setEditingDebt(null)
      setDebtForm(null)
    } catch (caught) {
      setModalError(caught instanceof Error ? caught.message : 'تعذر تعديل سجل الدين.')
    } finally {
      setModalBusy(false)
    }
  }

  async function executeInventoryDelete() {
    if (!deleteConfirm) return
    setModalError('')
    setModalBusy(true)
    try {
      if (deleteConfirm.type === 'debt') {
        await onDeleteDebt(deleteConfirm.id)
      } else {
        await onDeleteTransaction(deleteConfirm.id)
      }
      setDeleteConfirm(null)
    } catch (caught) {
      setModalError(caught instanceof Error ? caught.message : 'تعذر حذف السجل.')
    } finally {
      setModalBusy(false)
    }
  }

  function exportInventoryExcel() {
    exportExcel(
      `sind-inventory-${invDateFrom || 'all'}-to-${invDateTo || localToday()}`,
      'الجرد',
      inventoryItems.map((op, i) => ({
        'م': i + 1,
        'المرجع': op.reference ?? op.id.slice(0, 8),
        'التاريخ': op.date,
        'الوقت': op.time,
        'النوع': op.kindLabel,
        'الحساب': op.accountName,
        'الشخص': op.personName ?? '',
        'البيان': op.description,
        'المبلغ': op.amount,
        'العملة': op.currency,
        'ملاحظات': op.note,
      })),
    )
    onNotify?.(`تم تصدير ${inventoryItems.length} عملية إلى ملف Excel.`)
  }

  return (
    <div className="page-content batch-page">
      <div className="fintech-subpage-bar">
        {onBack && (
          <button type="button" className="fintech-back-btn" onClick={onBack} aria-label="رجوع">
            <ArrowRight size={20} />
          </button>
        )}
        <PageHeading
          eyebrow="دفتر القيد السريع والجرد"
          title="التسجيل المتعدد والجرد"
          description="سجّل عدة مصروفات وإيرادات وديون بتواريخ مختلفة دفعة واحدة دون خروج، مع جرد وتصفية فورية وتعديل وحذف مباشر وتصدير فواتير حسب التاريخ."
          action={
            <div className="heading-actions">
              <Button variant="outline" onClick={() => setRangeInvoiceOpen(true)}>
              <FileDown size={16} /> تصدير فاتورة بين تاريخين
            </Button>
            <Button variant="outline" onClick={exportInventoryExcel} disabled={!inventoryItems.length}>
              <Download size={16} /> جرد Excel
            </Button>
          </div>
        }
      />
      </div>

      <div className="filter-pills batch-mode-switcher" role="tablist" aria-label="عرض الصفحة">
        {([
          ['both', 'التسجيل المتعدد + الجرد معاً'],
          ['batch', 'التسجيل المتعدد فقط'],
          ['inventory', 'الجرد والتصفية والتعديل'],
        ] as const).map(([val, lbl]) => (
          <button
            key={val}
            type="button"
            role="tab"
            aria-selected={sectionTab === val}
            className={sectionTab === val ? 'filter-pill filter-pill-active' : 'filter-pill'}
            onClick={() => setSectionTab(val)}
          >
            {lbl}
          </button>
        ))}
      </div>

      {(sectionTab === 'both' || sectionTab === 'batch') && (
        <Panel
          className="batch-entry-panel"
          title="تسجيل متعدد (مصاريف · إيرادات · ديون · حوالات)"
          description="أضف أي عدد من العمليات بتواريخ مستقلة ثم احفظها كلها دفعة واحدة دون مغادرة الشاشة."
          action={
            <div className="batch-quick-add-bar">
              <Button type="button" size="sm" variant="outline" onClick={() => addRow('expense')}>+ مصروف</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => addRow('income')}>+ إيراد</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => addRow('debt-receivable')}>+ دين لي</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => addRow('debt-payable')}>+ دين عليّ</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addMultipleRows(3, 'expense')}>+ 3 صفوف</Button>
            </div>
          }
        >
          <form className="form-stack" onSubmit={submitBatch}>
            <div className="batch-defaults-bar">
              <Field label="الحساب الافتراضي">
                <select
                  className="form-input"
                  value={defaultAccount?.id ?? ''}
                  onChange={(e) => {
                    const acc = activeAccounts.find((a) => a.id === e.target.value)
                    setDefaultAccountId(e.target.value)
                    if (acc && !accountCurrencies(acc).includes(defaultCurrency)) {
                      setDefaultCurrency(acc.currency)
                    }
                  }}
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>{acc.name} · {accountCurrencies(acc).join('/')}</option>
                  ))}
                </select>
              </Field>
              <Field label="العملة الافتراضية">
                <select className="form-input" value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)}>
                  {defaultAccountCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="التاريخ الافتراضي">
                <input
                  className="form-input numeric-input"
                  type="date"
                  value={defaultDate}
                  onChange={(e) => setDefaultDate(e.target.value)}
                />
              </Field>
              <div className="batch-default-actions">
                <Button type="button" size="sm" variant="outline" onClick={applyDefaultDateToAll}>
                  تعميم التاريخ على الكل
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={applyDefaultAccountToAll}>
                  تعميم الحساب على الكل
                </Button>
              </div>
            </div>

            <div className="batch-rows-list">
              {rows.map((row, index) => {
                const rowAccount = activeAccounts.find((a) => a.id === row.accountId) ?? defaultAccount
                const rowCurrencies = rowAccount ? accountCurrencies(rowAccount) : [defaultCurrency]
                const isDebt = row.entryType === 'debt-receivable' || row.entryType === 'debt-payable'
                return (
                  <div className={`batch-row-card batch-row-${classifyKindTone(row.entryType)}`} key={row.localId}>
                    <div className="batch-row-header">
                      <span className="batch-row-badge">
                        <Layers size={14} /> عملية #{String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="batch-row-head-controls">
                        <select
                          className="form-input batch-kind-select"
                          value={row.entryType}
                          aria-label={`نوع العملية ${index + 1}`}
                          onChange={(e) => {
                            const nextType = e.target.value as BatchRowKind
                            updateRow(row.localId, {
                              entryType: nextType,
                              category: defaultCategoryForType(nextType, data),
                            })
                          }}
                        >
                          {(Object.entries(BATCH_ROW_KIND_LABELS) as [BatchRowKind, string][]).map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                          ))}
                        </select>
                        <IconButton label="تكرار هذا الصف" onClick={() => duplicateRow(row)}>
                          <CopyPlus size={16} />
                        </IconButton>
                        <IconButton
                          label="حذف هذا الصف"
                          onClick={() => setRows((curr) => (curr.length > 1 ? curr.filter((item) => item.localId !== row.localId) : curr))}
                          disabled={rows.length === 1}
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </div>
                    </div>

                    <div className="batch-row-grid">
                      <Field label={`المبلغ (${row.currency}) *`}>
                        <input
                          className="form-input numeric-input"
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          step="0.01"
                          value={row.amount}
                          onChange={(e) => updateRow(row.localId, { amount: e.target.value })}
                          placeholder="0.00"
                        />
                        <AmountWordsHint value={row.amount} currency={row.currency} />
                      </Field>

                      <Field label="التاريخ *">
                        <input
                          className="form-input numeric-input"
                          type="date"
                          value={row.date}
                          onChange={(e) => updateRow(row.localId, { date: e.target.value })}
                        />
                      </Field>

                      <Field label="الوقت">
                        <input
                          className="form-input numeric-input"
                          type="time"
                          dir="ltr"
                          value={row.time}
                          onChange={(e) => updateRow(row.localId, { time: e.target.value })}
                        />
                      </Field>

                      <Field label="الحساب">
                        <select
                          className="form-input"
                          value={rowAccount?.id ?? ''}
                          onChange={(e) => {
                            const nextAcc = activeAccounts.find((a) => a.id === e.target.value)
                            const nextCur = nextAcc && accountCurrencies(nextAcc).includes(row.currency)
                              ? row.currency
                              : nextAcc?.currency ?? defaultCurrency
                            updateRow(row.localId, { accountId: e.target.value, currency: nextCur })
                          }}
                        >
                          {activeAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>{acc.name}</option>
                          ))}
                        </select>
                      </Field>

                      <Field label="العملة">
                        <select
                          className="form-input"
                          value={row.currency}
                          onChange={(e) => updateRow(row.localId, { currency: e.target.value })}
                        >
                          {rowCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </Field>

                      <Field label={isDebt ? 'الشخص (مطلوب للدين) *' : 'الشخص (اختياري)'}>
                        <PersonPicker
                          data={data}
                          value={row.personName}
                          selectedPersonId={row.personId}
                          placeholder={isDebt ? 'اسم الشخص للدين...' : 'اسم الطرف أو اتركه فارغاً'}
                          onChange={({ name, personId }) =>
                            updateRow(row.localId, { personName: name, personId: personId ?? '' })
                          }
                        />
                      </Field>

                      <Field label="البيان / الوصف">
                        <input
                          className="form-input"
                          value={row.description}
                          onChange={(e) => updateRow(row.localId, { description: e.target.value })}
                          placeholder={isDebt ? 'سبب الدين أو رقم الفاتورة' : 'مثال: وقود، كهرباء، مبيعات يومية...'}
                          maxLength={160}
                        />
                      </Field>

                      <Field label={isDebt ? 'تاريخ الاستحقاق (اختياري)' : 'التصنيف'}>
                        {isDebt ? (
                          <input
                            className="form-input numeric-input"
                            type="date"
                            value={row.dueDate}
                            onChange={(e) => updateRow(row.localId, { dueDate: e.target.value })}
                          />
                        ) : (
                          <input
                            className="form-input"
                            list="batch-categories-list"
                            value={row.category}
                            onChange={(e) => updateRow(row.localId, { category: e.target.value })}
                            placeholder="التصنيف"
                            maxLength={60}
                          />
                        )}
                      </Field>

                      <Field label="طريقة الدفع">
                        <select
                          className="form-input"
                          value={row.method}
                          onChange={(e) => updateRow(row.localId, { method: e.target.value as DraftRow['method'] })}
                        >
                          <option value="cash">نقداً</option>
                          <option value="transfer">تحويل</option>
                          <option value="credit">آجل</option>
                        </select>
                      </Field>
                    </div>
                  </div>
                )
              })}
              <datalist id="batch-categories-list">
                {allCategoryOptions.map((cat) => <option key={cat} value={cat} />)}
              </datalist>
            </div>

            {batchSummary.filledCount > 0 && (
              <div className="batch-summary-strip">
                <div>
                  <small>الصفوف الجاهزة للحفظ</small>
                  <strong>{batchSummary.filledCount} من {rows.length}</strong>
                </div>
                {batchSummary.currencies.map(([curr, s]) => (
                  <div key={curr}>
                    <small>ملخص الدفعة · {curr}</small>
                    <strong>
                      +{formatMoney(s.income, curr, data.settings.numberFormat)} · −{formatMoney(s.expense, curr, data.settings.numberFormat)}
                      {(s.debtOut > 0 || s.debtIn > 0) ? ` · ديون ${formatMoney(roundMoney(s.debtOut + s.debtIn), curr, data.settings.numberFormat)}` : ''}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            {lastSavedNotice && (
              <div className="batch-success-banner" role="status">
                <CheckCheck size={17} />
                <span>{lastSavedNotice}</span>
              </div>
            )}
            {batchError && <div className="form-error" role="alert">{batchError}</div>}

            <div className="batch-footer-actions">
              <div className="batch-footer-left">
                <Button type="button" variant="outline" onClick={() => addRow('expense')}>
                  <Plus size={16} /> إضافة صف آخر
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setBatchError('')
                    setRows([createEmptyDraftRow(data, defaultAccount?.id ?? '', defaultCurrency, defaultDate, 'expense')])
                  }}
                >
                  <RotateCcw size={15} /> تفريغ المسودة
                </Button>
              </div>
              <Button type="submit" disabled={batchBusy}>
                <Save size={16} /> {batchBusy ? 'جارٍ الحفظ...' : `حفظ الكل دفعة واحدة (${rows.length})`}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {(sectionTab === 'both' || sectionTab === 'inventory') && (
        <Panel
          className="inventory-panel"
          title="الجرد والتصفية والتحكم بالتواريخ والتعديلات"
          description="استعرض جميع العمليات والديون المسجلة، صفّها بالتاريخ أو النوع أو الحساب، وعدّل التواريخ والمبالغ أو احذف فوراً."
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => setRangeInvoiceOpen(true)}>
              <FileDown size={15} /> تصدير فاتورة للفترة
            </Button>
          }
        >
          <div className="date-range-presets">
            <span className="preset-label"><CalendarRange size={14} /> الجرد السريع:</span>
            <button type="button" className="filter-pill" onClick={() => applyInvPreset('today')}>اليوم</button>
            <button type="button" className="filter-pill" onClick={() => applyInvPreset('week')}>آخر 7 أيام</button>
            <button type="button" className="filter-pill" onClick={() => applyInvPreset('month')}>هذا الشهر</button>
            <button type="button" className="filter-pill" onClick={() => applyInvPreset('all')}>كل التواريخ</button>
          </div>

          <div className="table-toolbar">
            <div className="filter-pills" role="group" aria-label="تصفية الجرد حسب النوع">
              {([
                ['all', 'الكل'],
                ['income', 'إيرادات'],
                ['expense', 'مصروفات'],
                ['debt', 'الديون'],
                ['remittance', 'حوالات'],
                ['other', 'أخرى'],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={invCategory === val ? 'filter-pill filter-pill-active' : 'filter-pill'}
                  onClick={() => setInvCategory(val)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <label className="invoice-date-filter">
              <span>من</span>
              <input className="form-input numeric-input" type="date" value={invDateFrom} onChange={(e) => setInvDateFrom(e.target.value)} />
            </label>
            <label className="invoice-date-filter">
              <span>إلى</span>
              <input className="form-input numeric-input" type="date" value={invDateTo} onChange={(e) => setInvDateTo(e.target.value)} />
            </label>
            <label className="invoice-currency-filter">
              <span>الحساب</span>
              <select className="form-input" value={invAccountId} onChange={(e) => setInvAccountId(e.target.value)}>
                <option value="">الكل</option>
                {activeAccounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
              </select>
            </label>
            <label className="invoice-currency-filter">
              <span>العملة</span>
              <select className="form-input" value={invCurrency} onChange={(e) => setInvCurrency(e.target.value)}>
                <option value="">الكل</option>
                {allCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="invoice-currency-filter">
              <span>الترتيب</span>
              <select className="form-input" value={invSort} onChange={(e) => setInvSort(e.target.value as typeof invSort)}>
                <option value="newest">الأحدث</option>
                <option value="oldest">الأقدم</option>
                <option value="highest">الأعلى مبلغاً</option>
              </select>
            </label>
            <div className="inline-search">
              <Search size={17} />
              <input value={invSearch} onChange={(e) => setInvSearch(e.target.value)} placeholder="بحث بالبيان، الشخص، التاريخ، المبلغ..." />
            </div>
          </div>

          {inventoryTotals.length > 0 && (
            <div className="inventory-totals-strip">
              <div className="inventory-total-card">
                <small>عدد العمليات المطابقة</small>
                <strong>{inventoryItems.length} عملية</strong>
              </div>
              {inventoryTotals.map(([curr, s]) => (
                <div className="inventory-total-card" key={curr}>
                  <small>جرد الفترة · {curr} ({s.count} عمليات)</small>
                  <div className="inventory-total-numbers">
                    <span className="text-green">داخل: {formatMoney(s.inflows, curr, data.settings.numberFormat)}</span>
                    <span className="text-amber">خارج: {formatMoney(s.outflows, curr, data.settings.numberFormat)}</span>
                    <strong>الصافي: {formatMoney(s.net, curr, data.settings.numberFormat)}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}

          {modalError && !editingTx && !editingDebt && !deleteConfirm && (
            <div className="form-error" role="alert">{modalError}</div>
          )}

          {inventoryItems.length === 0 ? (
            <EmptyState
              title="لا توجد عمليات مطابقة للتصفية"
              description="سجّل عمليات جديدة في نموذج التسجيل المتعدد أعلاه أو عدّل نطاق التواريخ."
            />
          ) : (
            <div className="data-table-wrap">
              <table className="data-table inventory-table">
                <thead>
                  <tr>
                    <th>التاريخ والوقت</th>
                    <th>النوع</th>
                    <th>البيان والشخص</th>
                    <th>الحساب</th>
                    <th>المبلغ</th>
                    <th>تحكم</th>
                  </tr>
                </thead>
                <tbody>
                  {inventoryItems.map((op) => {
                    const isTransfer = op.kind === 'transfer-in' || op.kind === 'transfer-out' || op.kind === 'fee'
                    const isInvoiceLinked = Boolean(op.invoiceId)
                    const debtObj = op.debtId ? data.debts.find((d) => d.id === op.debtId) : undefined
                    const canDeleteDebt = debtObj ? !debtObj.reversed && !debtObj.payments.some((p) => !p.reversed) : false
                    const isDebtRepayment = op.kind === 'repayment-in' || op.kind === 'repayment-out'
                    const canDirectEdit = !isTransfer && !isInvoiceLinked && !isDebtRepayment
                    const canDirectDelete = !isTransfer && !isInvoiceLinked && !isDebtRepayment && (!op.debtId || canDeleteDebt)

                    return (
                      <tr key={op.id}>
                        <td>
                          <strong>{formatDate(op.date, undefined, data.settings.dateFormat)}</strong>
                          <small className="table-subtext" dir="ltr">{op.time}</small>
                        </td>
                        <td>
                          <span className={`kind-chip ${op.signedDelta > 0 ? 'kind-in' : op.signedDelta < 0 ? 'kind-out' : ''}`}>
                            {op.signedDelta > 0 ? <ArrowDownLeft size={14} /> : op.signedDelta < 0 ? <ArrowUpRight size={14} /> : null}
                            {op.kindLabel}
                          </span>
                        </td>
                        <td>
                          <strong>{op.description}</strong>
                          {op.personName && <small className="table-subtext">{op.personName}</small>}
                          {op.note && <small className="table-subtext">{op.note}</small>}
                          {debtObj && (
                            <small className="table-subtext">
                              متبقي على الدين: {formatMoney(remainingDebt(debtObj), op.currency, data.settings.numberFormat)}
                            </small>
                          )}
                        </td>
                        <td>{op.accountName}</td>
                        <td>
                          <strong className={op.signedDelta > 0 ? 'text-green' : op.signedDelta < 0 ? 'text-amber' : ''}>
                            {op.signedDelta > 0 ? '+' : op.signedDelta < 0 ? '−' : ''}
                            {formatMoney(op.amount, op.currency, data.settings.numberFormat)}
                          </strong>
                        </td>
                        <td>
                          <div className="table-actions">
                            {canDirectEdit && (
                              <IconButton label="تعديل التاريخ والبيانات" onClick={() => openInventoryItemEdit(op.id, op.debtId)}>
                                <Pencil size={15} />
                              </IconButton>
                            )}
                            {canDirectDelete && (
                              <IconButton
                                label="حذف السجل"
                                onClick={() => {
                                  setModalError('')
                                  setDeleteConfirm({
                                    type: op.debtId ? 'debt' : 'tx',
                                    id: op.debtId ?? op.id,
                                    title: op.description,
                                    amount: op.amount,
                                    currency: op.currency,
                                  })
                                }}
                              >
                                <Trash2 size={15} />
                              </IconButton>
                            )}
                            {!canDirectDelete && !isTransfer && !isInvoiceLinked && !isDebtRepayment && (
                              <IconButton label="عكس بقيد تصحيحي" onClick={() => void onReverseTransaction(op.id)}>
                                <Undo2 size={15} />
                              </IconButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* Edit Standalone Transaction Modal */}
      <Modal open={!!editingTx && !!txForm} onClose={() => { setEditingTx(null); setTxForm(null) }} title="تعديل العملية والتحكم بالتاريخ" wide>
        {editingTx && txForm && (
          <form className="form-stack" onSubmit={saveInventoryTxEdit}>
            <div className="form-grid-two">
              <Field label="نوع العملية">
                <select className="form-input" value={txForm.kind} onChange={(e) => setTxForm({ ...txForm, kind: e.target.value as TransactionKind })}>
                  {(['income', 'expense', 'remittance-in', 'remittance-out', 'deposit', 'withdrawal', 'note', 'other'] as const).map((k) => (
                    <option key={k} value={k}>{k === 'income' ? 'إيراد' : k === 'expense' ? 'مصروف' : k === 'remittance-in' ? 'حوالة واردة' : k === 'remittance-out' ? 'حوالة صادرة' : k === 'deposit' ? 'إيداع' : k === 'withdrawal' ? 'سحب' : k === 'note' ? 'ملاحظة' : 'أخرى'}</option>
                  ))}
                </select>
              </Field>
              <Field label="الحساب">
                <select
                  className="form-input"
                  value={txForm.accountId}
                  onChange={(e) => {
                    const acc = activeAccounts.find((a) => a.id === e.target.value)
                    const nextCurr = acc && accountCurrencies(acc).includes(txForm.currency) ? txForm.currency : acc?.currency ?? txForm.currency
                    setTxForm({ ...txForm, accountId: e.target.value, currency: nextCurr })
                  }}
                >
                  {activeAccounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="form-grid-three">
              <Field label={`المبلغ (${txForm.currency})`}>
                <input className="form-input numeric-input" type="number" step="0.01" min="0.01" value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} required />
                <AmountWordsHint value={txForm.amount} currency={txForm.currency} />
              </Field>
              <Field label="التاريخ">
                <input className="form-input numeric-input" type="date" value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} required />
              </Field>
              <Field label="الوقت">
                <input className="form-input numeric-input" type="time" dir="ltr" value={txForm.time} onChange={(e) => setTxForm({ ...txForm, time: e.target.value })} required />
              </Field>
            </div>
            <div className="form-grid-two">
              <Field label="التصنيف">
                <input className="form-input" list="batch-categories-list" value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} />
              </Field>
              <Field label="الشخص المرتبط">
                <PersonPicker
                  data={data}
                  value={txForm.personName}
                  selectedPersonId={txForm.personId}
                  onChange={({ name, personId }) => setTxForm({ ...txForm, personName: name, personId: personId ?? '' })}
                />
              </Field>
            </div>
            <Field label="البيان / الوصف">
              <input className="form-input" value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} />
            </Field>
            <Field label="ملاحظات">
              <textarea className="form-input form-textarea" rows={2} value={txForm.note} onChange={(e) => setTxForm({ ...txForm, note: e.target.value })} />
            </Field>
            {modalError && <div className="form-error" role="alert">{modalError}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => { setEditingTx(null); setTxForm(null) }}>إلغاء</Button>
              <Button type="submit" disabled={modalBusy}>{modalBusy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Debt Modal (including Date, Amount, Account when unpaid) */}
      <Modal open={!!editingDebt && !!debtForm} onClose={() => { setEditingDebt(null); setDebtForm(null) }} title="تعديل الدين والتحكم بالتاريخ" wide>
        {editingDebt && debtForm && (
          <form className="form-stack" onSubmit={saveInventoryDebtEdit}>
            {editingDebt.payments.length > 0 && (
              <div className="batch-info-note">
                هذا الدين يحتوي على دفعات مسددة؛ يمكنك تعديل الشخص والتاريخ والاستحقاق والملاحظة مع بقاء أصل المبلغ محمياً.
              </div>
            )}
            <div className="form-grid-two">
              <Field label="نوع / اتجاه الدين">
                <select
                  className="form-input"
                  value={debtForm.direction}
                  disabled={editingDebt.payments.length > 0 || Boolean(editingDebt.reversed)}
                  onChange={(e) => setDebtForm({ ...debtForm, direction: e.target.value as 'receivable' | 'payable' })}
                >
                  <option value="receivable">مستحق لي (أقرضت)</option>
                  <option value="payable">مستحق عليّ (اقترضت)</option>
                </select>
              </Field>
              <Field label="الشخص">
                <PersonPicker
                  data={data}
                  value={debtForm.personName}
                  selectedPersonId={debtForm.personId}
                  required
                  onChange={({ name, personId }) => setDebtForm({ ...debtForm, personName: name, personId: personId ?? '' })}
                />
              </Field>
            </div>
            <div className="form-grid-two">
              <Field label="الحساب">
                <select
                  className="form-input"
                  value={debtForm.accountId}
                  disabled={editingDebt.payments.length > 0 || Boolean(editingDebt.reversed)}
                  onChange={(e) => {
                    const acc = activeAccounts.find((a) => a.id === e.target.value)
                    const nextCurr = acc && accountCurrencies(acc).includes(debtForm.currency) ? debtForm.currency : acc?.currency ?? debtForm.currency
                    setDebtForm({ ...debtForm, accountId: e.target.value, currency: nextCurr })
                  }}
                >
                  {activeAccounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                </select>
              </Field>
              <Field label={`المبلغ الأصلي (${debtForm.currency})`}>
                <input
                  className="form-input numeric-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  disabled={editingDebt.payments.length > 0 || Boolean(editingDebt.reversed)}
                  value={debtForm.originalAmount}
                  onChange={(e) => setDebtForm({ ...debtForm, originalAmount: e.target.value })}
                  required
                />
                <AmountWordsHint value={debtForm.originalAmount} currency={debtForm.currency} />
              </Field>
            </div>
            <div className="form-grid-three">
              <Field label="تاريخ الدين">
                <input className="form-input numeric-input" type="date" value={debtForm.date} onChange={(e) => setDebtForm({ ...debtForm, date: e.target.value })} required />
              </Field>
              <Field label="الوقت">
                <input className="form-input numeric-input" type="time" dir="ltr" value={debtForm.time} onChange={(e) => setDebtForm({ ...debtForm, time: e.target.value })} required />
              </Field>
              <Field label="تاريخ الاستحقاق">
                <input className="form-input numeric-input" type="date" value={debtForm.dueDate} onChange={(e) => setDebtForm({ ...debtForm, dueDate: e.target.value })} />
              </Field>
            </div>
            <Field label="ملاحظة">
              <textarea className="form-input form-textarea" rows={2} value={debtForm.note} onChange={(e) => setDebtForm({ ...debtForm, note: e.target.value })} />
            </Field>
            {modalError && <div className="form-error" role="alert">{modalError}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => { setEditingDebt(null); setDebtForm(null) }}>إلغاء</Button>
              <Button type="submit" disabled={modalBusy}>{modalBusy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal open={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="تأكيد حذف السجل">
        {deleteConfirm && (
          <div className="form-stack">
            <p className="confirm-copy">
              سيُحذف سجل <strong>{deleteConfirm.title}</strong> بمبلغ{' '}
              {formatMoney(deleteConfirm.amount, deleteConfirm.currency, data.settings.numberFormat)} نهائياً، مع تحديث رصيد الحساب تلقائياً.
            </p>
            {modalError && <div className="form-error" role="alert">{modalError}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setDeleteConfirm(null)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void executeInventoryDelete()} disabled={modalBusy}>
                {modalBusy ? 'جارٍ الحذف...' : 'حذف نهائي'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <DateRangeInvoiceModal
        open={rangeInvoiceOpen}
        onClose={() => setRangeInvoiceOpen(false)}
        data={data}
        initialDateFrom={invDateFrom || undefined}
        initialDateTo={invDateTo || undefined}
        initialAccountId={invAccountId || undefined}
        initialCurrency={invCurrency || undefined}
        initialCategory={invCategory}
        onSaveInvoice={onSaveInvoice}
        onSaveDocument={onSaveDocument}
        onNotify={onNotify}
      />
    </div>
  )
}

function classifyKindTone(type: BatchRowKind) {
  if (type === 'income' || type === 'remittance-in' || type === 'deposit') return 'in'
  if (type === 'debt-receivable' || type === 'debt-payable') return 'debt'
  return 'out'
}
