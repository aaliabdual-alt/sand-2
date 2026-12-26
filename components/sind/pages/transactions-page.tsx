'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarRange, CheckCircle2, ChevronDown, Download, FileText, Layers, Paperclip, Pencil,
  Plus, Printer, RotateCcw, Search, Share2, Trash2, Undo2, WalletCards,
} from 'lucide-react'
import type { Attachment, CashDirection, Person, Transaction, TransactionKind, VaultData } from '@/lib/sind/types'
import type { TransactionPresetKind } from '../view-types'
import {
  accountBalance, accountCurrencies, formatDate, formatMoney, generateReferenceCode,
  localIsoDate, newId, normalizeArabicText, periodMovement, roundMoney,
  transactionCurrency, transactionDelta,
} from '@/lib/sind/calculations'
import { exportExcel, fileToAttachment, localToday, printDocument } from '@/lib/sind/browser'
import { exportOperationPdf, shareOperation } from '@/lib/sind/operation-actions'
import { PersonPicker } from '../person-picker'
import { AmountWordsHint, Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel } from '../ui'

const kindLabels: Record<TransactionKind, string> = {
  income: 'إيراد', expense: 'مصروف', 'remittance-in': 'حوالة واردة', 'remittance-out': 'حوالة صادرة',
  'transfer-in': 'تحويل مستلم', 'transfer-out': 'تحويل مرسل', 'debt-out': 'دين مستحق لي', 'debt-in': 'دين مستحق عليّ',
  'repayment-in': 'تسديد وارد', 'repayment-out': 'تسديد صادر', deposit: 'إيداع', withdrawal: 'سحب',
  note: 'ملاحظة مالية', other: 'عملية أخرى', fee: 'رسوم', correction: 'قيد تصحيحي',
}

const entryKinds: TransactionKind[] = ['income', 'expense', 'remittance-in', 'remittance-out', 'deposit', 'withdrawal', 'correction', 'note', 'other']

export function TransactionsPage({ data, onBack, returnOnClose = false, onSave, onReverse, onDelete, onClearOperations, onOpenBatchEntry, initialKind, onInitialKindUsed, initialPerson, onInitialPersonUsed, initialAccountId, onInitialAccountUsed, editRequest, onEditRequestHandled, createRequestId, onCreateRequestHandled }: {
  data: VaultData
  onBack?: () => void
  returnOnClose?: boolean
  onSave: (transaction: Transaction, editId?: string) => Promise<void>
  onReverse: (transactionId: string) => Promise<void>
  onDelete: (transactionId: string) => Promise<void>
  onClearOperations?: (scope: 'account' | 'all', accountId?: string) => Promise<void>
  onOpenBatchEntry?: () => void
  initialKind?: TransactionPresetKind
  onInitialKindUsed?: () => void
  initialPerson?: Person | null
  onInitialPersonUsed: () => void
  initialAccountId?: string
  onInitialAccountUsed?: () => void
  editRequest: { transactionId: string; id: number } | null
  onEditRequestHandled: (id: number) => void
  createRequestId: number
  onCreateRequestHandled: (id: number) => void
}) {
  const [filter, setFilter] = useState<'all' | 'income' | 'expense' | 'transfer' | 'debt' | 'correction' | 'other'>('all')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'highest'>('newest')
  const [accountId, setAccountId] = useState(data.accounts.find((account) => !account.archived)?.id ?? '')
  const [currencyCode, setCurrencyCode] = useState(data.accounts.find((account) => !account.archived)?.currency ?? data.settings.defaultCurrency)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [reverseTarget, setReverseTarget] = useState<Transaction | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null)
  const [clearModalOpen, setClearModalOpen] = useState(false)
  const [clearScope, setClearScope] = useState<'account' | 'all'>('account')
  const [kind, setKind] = useState<TransactionKind>('income')
  const [direction, setDirection] = useState<CashDirection>('in')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(localToday())
  const [time, setTime] = useState(localTime())
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [note, setNote] = useState('')
  const [method, setMethod] = useState<'cash' | 'transfer' | 'credit'>('cash')
  const [personName, setPersonName] = useState('')
  const [selectedPersonId, setSelectedPersonId] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [error, setError] = useState('')
  const [savedBanner, setSavedBanner] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState(false)
  const [extrasOpen, setExtrasOpen] = useState(false)

  const activeAccounts = data.accounts.filter((account) => !account.archived).sort((a, b) => a.order - b.order)
  const selectedAccount = activeAccounts.find((account) => account.id === accountId) ?? activeAccounts[0]
  const currencies = selectedAccount ? accountCurrencies(selectedAccount) : []
  const currency = selectedAccount && currencies.includes(currencyCode) ? currencyCode : selectedAccount?.currency ?? data.settings.defaultCurrency

  const monthStart = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`
  const movement = periodMovement(data, monthStart, localIsoDate(new Date()), { accountId: selectedAccount?.id, currency, includeTransfers: true })

  const transactions = useMemo(() => {
    const term = normalizeArabicText(search)
    const filtered = data.transactions.filter((transaction) => {
      const matchesAccount = (transaction.accountId ?? data.accounts[0]?.id) === selectedAccount?.id
      const isDebt = transaction.kind.startsWith('debt') || transaction.kind.startsWith('repayment')
      const isTransfer = transaction.kind === 'transfer-in' || transaction.kind === 'transfer-out'
      const isCorrection = transaction.kind === 'correction' || Boolean(transaction.reversalOf)
      const isOther = ['note', 'other', 'fee', 'deposit', 'withdrawal', 'remittance-in', 'remittance-out'].includes(transaction.kind)
      const matchesFilter = filter === 'all' || (filter === 'debt' ? isDebt : filter === 'transfer' ? isTransfer : filter === 'correction' ? isCorrection : filter === 'other' ? isOther : transaction.kind === filter)
      if (!matchesAccount || transactionCurrency(data, transaction) !== currency || !matchesFilter) return false
      if (dateFrom && transaction.date < dateFrom) return false
      if (dateTo && transaction.date > dateTo) return false
      if (!term) return true
      const haystack = normalizeArabicText(
        `${transaction.reference ?? ''} ${transaction.description} ${transaction.category} ${transaction.amount} ${transaction.date} ${transaction.time ?? ''} ${transaction.personName ?? ''} ${kindLabels[transaction.kind]} ${transaction.note ?? ''}`,
      )
      return haystack.includes(term)
    })

    return filtered.sort((a, b) => {
      if (sortOrder === 'highest') return b.amount - a.amount
      const keyA = `${a.date}${a.time ?? ''}${a.createdAt}`
      const keyB = `${b.date}${b.time ?? ''}${b.createdAt}`
      return sortOrder === 'oldest' ? keyA.localeCompare(keyB) : keyB.localeCompare(keyA)
    })
  }, [data, filter, search, selectedAccount?.id, currency, dateFrom, dateTo, sortOrder])

  useEffect(() => {
    if (!activeAccounts.some((account) => account.id === accountId)) {
      const firstAccount = activeAccounts[0]
      setAccountId(firstAccount?.id ?? '')
      setCurrencyCode(firstAccount?.currency ?? data.settings.defaultCurrency)
    }
  }, [activeAccounts, accountId, data.settings.defaultCurrency])

  function openCreate(person?: Person | null, explicitAccountId?: string, presetKind?: TransactionPresetKind) {
    const resolvedKind: TransactionKind = presetKind ?? (person ? 'expense' : 'income')
    const isIncoming = resolvedKind === 'income' || resolvedKind === 'remittance-in' || resolvedKind === 'deposit'
    setEditing(null)
    setKind(resolvedKind)
    setDirection(isIncoming ? 'in' : 'out')
    setAmount('')
    setDate(localToday())
    setTime(localTime())
    setCategory(
      resolvedKind === 'income'
        ? data.settings.incomeCategories[0] ?? ''
        : resolvedKind === 'expense'
          ? data.settings.expenseCategories[0] ?? ''
          : resolvedKind === 'correction'
            ? 'قيد تصحيحي'
            : '',
    )
    setDescription('')
    setNote('')
    setMethod(resolvedKind.startsWith('remittance') ? 'transfer' : 'cash')
    setPersonName(person?.name ?? '')
    setSelectedPersonId(person?.id ?? '')
    const preferredCurrency = person?.currency ?? data.settings.defaultCurrency
    const explicitAccount = explicitAccountId ? activeAccounts.find((account) => account.id === explicitAccountId) : undefined
    const preferredAccount = explicitAccount ?? (person
      ? activeAccounts.find((account) => accountCurrencies(account).includes(preferredCurrency))
      : activeAccounts.find((account) => account.id === accountId))
    const nextAccount = preferredAccount ?? activeAccounts[0]
    if (nextAccount) {
      setAccountId(nextAccount.id)
      setCurrencyCode(
        explicitAccount
          ? nextAccount.currency
          : accountCurrencies(nextAccount).includes(preferredCurrency)
            ? preferredCurrency
            : nextAccount.currency,
      )
    }
    setAttachments([])
    setError('')
    setSavedBanner('')
    setDuplicateWarning(false)
    setExtrasOpen(Boolean(person))
    setFormOpen(true)
  }

  function closeForm() {
    setFormOpen(false)
    if (returnOnClose && onBack) {
      onBack()
    }
  }

  useEffect(() => {
    if (initialAccountId && activeAccounts.some((acc) => acc.id === initialAccountId)) {
      const target = activeAccounts.find((acc) => acc.id === initialAccountId)!
      setAccountId(target.id)
      setCurrencyCode(target.currency)
      if (createRequestId) {
        openCreate(initialPerson, target.id, initialKind)
      }
      onInitialAccountUsed?.()
      onInitialKindUsed?.()
    } else if (initialPerson) {
      openCreate(initialPerson, undefined, initialKind)
      onInitialPersonUsed()
      onInitialKindUsed?.()
    } else if (createRequestId) {
      openCreate(undefined, undefined, initialKind)
      onInitialKindUsed?.()
    }
    if (createRequestId) onCreateRequestHandled(createRequestId)
  }, [initialPerson?.id, initialAccountId, createRequestId])

  useEffect(() => {
    if (!editRequest) return
    const transaction = data.transactions.find((item) => item.id === editRequest.transactionId)
    if (transaction) openEdit(transaction)
    onEditRequestHandled(editRequest.id)
  }, [editRequest?.id])

  function openEdit(transaction: Transaction) {
    const transactionAccount = activeAccounts.find((account) => account.id === (transaction.accountId ?? data.accounts[0]?.id))
    if (!transactionAccount) {
      setError('لا يمكن تعديل حركة حساب غير نشط.')
      return
    }
    setAccountId(transactionAccount.id)
    const transactionCurrencyCode = transaction.currency ?? transactionAccount.currency
    setCurrencyCode(accountCurrencies(transactionAccount).includes(transactionCurrencyCode) ? transactionCurrencyCode : transactionAccount.currency)
    setEditing(transaction)
    setKind(transaction.kind)
    setDirection(transaction.direction ?? 'in')
    setAmount(String(transaction.amount))
    setDate(transaction.date)
    setTime(transaction.time ?? '12:00')
    setCategory(transaction.category)
    setDescription(transaction.description)
    setNote(transaction.note ?? '')
    setMethod(transaction.method)
    const matchedPerson = transaction.personId ? data.people.find((p) => p.id === transaction.personId) : undefined
    setPersonName(matchedPerson?.name ?? transaction.personName ?? '')
    setSelectedPersonId(matchedPerson?.id ?? transaction.personId ?? '')
    setAttachments([...transaction.attachments])
    setError('')
    setSavedBanner('')
    setDuplicateWarning(false)
    setFormOpen(true)
  }

  async function saveTransaction(event?: FormEvent<HTMLFormElement>, allowSimilar = false, keepOpen = false) {
    event?.preventDefault()
    setError('')
    setSavedBanner('')
    const account = activeAccounts.find((item) => item.id === accountId)
    const value = kind === 'note' ? Number(amount || 0) : Number(amount)
    if (!account) { setError('أضف حساباً نشطاً قبل تسجيل الحركة.'); return }
    if (kind !== 'note' && (!Number.isFinite(value) || value <= 0 || value > 9_000_000_000_000)) { setError('أدخل مبلغاً موجباً وصحيحاً.'); return }
    if (kind === 'note' && (!Number.isFinite(value) || value < 0 || value > 9_000_000_000_000)) { setError('تحقق من المبلغ المرتبط بالملاحظة.'); return }

    const resolvedPerson = selectedPersonId
      ? data.people.find((item) => item.id === selectedPersonId)
      : undefined
    const normalizedDescription = description.trim().toLocaleLowerCase('ar')
    const duplicate = !editing && data.transactions.some(
      (item) =>
        item.accountId === account.id &&
        transactionCurrency(data, item) === currency &&
        item.kind === kind &&
        item.amount === value &&
        item.date === date &&
        item.time === time &&
        item.category.trim().toLocaleLowerCase('ar') === category.trim().toLocaleLowerCase('ar') &&
        item.description.trim().toLocaleLowerCase('ar') === normalizedDescription,
    )
    if (duplicate && !allowSimilar) { setDuplicateWarning(true); return }
    const now = new Date().toISOString()
    const transaction: Transaction = {
      id: editing?.id ?? newId(),
      reference: editing?.reference ?? generateReferenceCode('TX', data.transactions.length),
      kind,
      amount: roundMoney(value),
      date,
      time,
      accountId: account.id,
      currency,
      direction: kind === 'other' || kind === 'correction' ? direction : kind === 'note' ? 'none' : undefined,
      status: 'active',
      category: category.trim(),
      description: description.trim(),
      note: note.trim(),
      method,
      personId: resolvedPerson?.id,
      personName: (resolvedPerson?.name ?? personName.trim()) || undefined,
      attachments,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    }
    setBusy(true)
    try {
      await onSave(transaction, editing?.id)
      setDuplicateWarning(false)
      if (keepOpen && !editing) {
        setAmount('')
        setDescription('')
        setNote('')
        setAttachments([])
        setTime(localTime())
        setSavedBanner(`تم حفظ ${kindLabels[kind]} بنجاح (${formatMoney(transaction.amount, currency, data.settings.numberFormat)}). أدخل العملية التالية مباشرة.`)
      } else {
        setFormOpen(false)
        if (returnOnClose && onBack) {
          onBack()
        }
      }
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حفظ الحركة.') }
    finally { setBusy(false) }
  }

  async function addAttachments(files: FileList | null) {
    if (!files?.length) return
    try {
      const additions = await Promise.all(Array.from(files).map(fileToAttachment))
      setAttachments((current) => [...current, ...additions].slice(0, 8))
      setError('')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر قراءة المرفقات.') }
  }

  async function confirmReverse() {
    if (!reverseTarget) return
    setBusy(true)
    try { await onReverse(reverseTarget.id); setReverseTarget(null) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر عكس الحركة.') }
    finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setBusy(true)
    try { await onDelete(deleteTarget.id); setDeleteTarget(null) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حذف السجل.') }
    finally { setBusy(false) }
  }

  async function confirmClearOperations() {
    if (!onClearOperations) return
    setBusy(true)
    setError('')
    try {
      await onClearOperations(clearScope, clearScope === 'account' ? selectedAccount?.id : undefined)
      setClearModalOpen(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تصفير العمليات.')
    } finally {
      setBusy(false)
    }
  }

  async function handleShareTx(transaction: Transaction) {
    setError('')
    setActionNotice('')
    setActionBusyId(transaction.id)
    try {
      const result = await shareOperation(data, transaction)
      if (result === 'copied') setActionNotice('تم نسخ تفاصيل العملية للمشاركة.')
      else if (result === 'shared') setActionNotice('تمت مشاركة تفاصيل العملية.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذرت مشاركة العملية.')
    } finally {
      setActionBusyId(null)
    }
  }

  async function handlePdfTx(transaction: Transaction) {
    setError('')
    setActionNotice('')
    setActionBusyId(transaction.id)
    try {
      const result = await exportOperationPdf(data, transaction)
      if (result === 'downloaded') setActionNotice('تم تصدير إيصال العملية بصيغة PDF بنجاح.')
      else if (result === 'shared') setActionNotice('تمت مشاركة ملف PDF للعملية.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إنشاء ملف PDF للعملية.')
    } finally {
      setActionBusyId(null)
    }
  }

  function exportCurrent() {
    const reversedIds = new Set(data.transactions.flatMap((transaction) => transaction.reversalOf ? [transaction.reversalOf] : []))
    exportExcel(`sind-transactions-${localToday()}`, 'الحركات', transactions.map((item) => ({
      'المرجع': item.reference ?? item.id.slice(0, 8),
      'التاريخ': item.date,
      'الوقت': item.time ?? '',
      'نوع الحركة': kindLabels[item.kind],
      'الحساب': data.accounts.find((account) => account.id === item.accountId)?.name ?? '',
      'التصنيف': item.category,
      'البيان': item.description,
      'الشخص': item.personName ?? '',
      'طريقة الدفع': item.method === 'cash' ? 'نقداً' : item.method === 'transfer' ? 'تحويل' : 'آجل',
      'المبلغ': item.amount,
      'العملة': item.currency ?? currency,
      'الحالة': item.status === 'reversed' || reversedIds.has(item.id) ? 'معكوسة بقيد تصحيحي' : 'نشطة',
      'ملاحظات': item.note ?? '',
    })))
  }

  function wasReversed(transaction: Transaction) {
    return transaction.status === 'reversed' || data.transactions.some((item) => item.reversalOf === transaction.id)
  }

  function canDeleteTransaction(transaction: Transaction) {
    return entryKinds.includes(transaction.kind) && !transaction.debtId && !transaction.invoiceId && !transaction.transferId && !transaction.reversalOf && !wasReversed(transaction)
  }

  function canReverse(transaction: Transaction) {
    return !wasReversed(transaction) && !transaction.debtId && !transaction.invoiceId && !transaction.transferId && !transaction.reversalOf && transaction.kind !== 'note' && transaction.kind !== 'correction' && transactionDelta(transaction.kind, transaction.amount, transaction.direction) !== 0
  }

  function linkedHint(transaction: Transaction): string | null {
    if (transaction.debtId) return 'مرتبطة بدين'
    if (transaction.invoiceId) return 'مرتبطة بفاتورة'
    if (transaction.transferId) return 'تحويل داخلي'
    if (transaction.reversalOf) return 'قيد عكسي'
    return null
  }

  const hasAnyOpsOrBalances = data.transactions.length > 0 || data.debts.length > 0 || data.invoices.length > 0 || data.accounts.some((acc) => acc.openingBalance !== 0)

  return (
    <div className="page-content">
      <div className="fintech-subpage-bar">
        {onBack && (
          <button type="button" className="fintech-back-btn" onClick={onBack} aria-label="رجوع">
            <ArrowRight size={20} />
          </button>
        )}
        <PageHeading
          eyebrow="السجل المالي الموحد"
          title="الحركات المالية"
          description="سجل الإيرادات والمصروفات والحوالات مع إمكانية التعديل والحذف وتصفير العمليات."
          action={
            <div className="heading-actions">
              {onOpenBatchEntry && (
                <Button variant="secondary" onClick={onOpenBatchEntry}><Layers size={16} /> تسجيل متعدد وجرد</Button>
              )}
              {onClearOperations && (
                <Button
                  variant="outline"
                  onClick={() => { setError(''); setClearScope(selectedAccount ? 'account' : 'all'); setClearModalOpen(true) }}
                  disabled={!hasAnyOpsOrBalances}
                >
                  <RotateCcw size={16} /> تصفير العمليات
                </Button>
              )}
              <Button variant="outline" onClick={printDocument} disabled={!transactions.length}><Printer size={16} /> طباعة / PDF</Button>
              <Button variant="outline" onClick={exportCurrent} disabled={!transactions.length}><Download size={16} /> Excel</Button>
              <Button onClick={() => openCreate()}><Plus size={17} /> حركة جديدة</Button>
            </div>
          }
        />
      </div>

      <section className="stats-grid stats-grid-four" aria-label="ملخص المبالغ">
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-net"><WalletCards size={17} /></span><span><small>الرصيد الحالي · {selectedAccount?.name ?? 'الحساب'}</small><strong>{selectedAccount ? formatMoney(accountBalance(data, selectedAccount, currency), currency, data.settings.numberFormat) : '0'}</strong></span></div>
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-in"><ArrowDownLeft size={17} /></span><span><small>المدخلات هذا الشهر</small><strong>{formatMoney(movement.input, currency, data.settings.numberFormat)}</strong></span></div>
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-out"><ArrowUpRight size={17} /></span><span><small>المخرجات هذا الشهر</small><strong>{formatMoney(movement.output, currency, data.settings.numberFormat)}</strong></span></div>
        <div className="mini-stat-card"><span className="mini-stat-icon mini-stat-net"><WalletCards size={17} /></span><span><small>صافي حركة الشهر</small><strong className={movement.net < 0 ? 'text-danger' : 'text-green'}>{formatMoney(movement.net, currency, data.settings.numberFormat)}</strong></span></div>
      </section>

      <Panel className="transaction-account-toolbar">
        <Field label="الحساب">
          <select
            className="form-input"
            value={selectedAccount?.id ?? ''}
            onChange={(event) => {
              const nextAccount = activeAccounts.find((account) => account.id === event.target.value)
              setAccountId(event.target.value)
              setCurrencyCode(nextAccount && accountCurrencies(nextAccount).includes(currency) ? currency : nextAccount?.currency ?? data.settings.defaultCurrency)
            }}
          >
            {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {accountCurrencies(account).join(' / ')}</option>)}
          </select>
        </Field>
        {currencies.length > 1 && (
          <Field label="عملة العرض">
            <select className="form-input" value={currency} onChange={(event) => setCurrencyCode(event.target.value)}>
              {currencies.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
        )}
        <span className="transaction-currency-pill">{selectedAccount?.name ?? 'لا يوجد حساب'} · {currency}</span>
      </Panel>

      <Panel className="transaction-table-panel">
        {actionNotice && !formOpen && !reverseTarget && !deleteTarget && (
          <div className="tx-status-toast" role="status">
            <CheckCircle2 size={16} />
            <span>{actionNotice}</span>
          </div>
        )}
        {error && !formOpen && !reverseTarget && !deleteTarget && <div className="form-error" role="alert">{error}</div>}
        <div className="table-toolbar">
          <div className="filter-pills" role="group" aria-label="تصفية الحركات">
            {([['all', 'الكل'], ['income', 'إيرادات'], ['expense', 'مصروفات'], ['transfer', 'حوالات'], ['debt', 'الديون'], ['correction', 'التصحيحات'], ['other', 'أخرى']] as const).map(([value, label]) => (
              <button key={value} type="button" className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setFilter(value)}>{label}</button>
            ))}
          </div>
          <label className="invoice-date-filter">
            <span><CalendarRange size={14} /> من</span>
            <input className="form-input" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          </label>
          <label className="invoice-date-filter">
            <span>إلى</span>
            <input className="form-input" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          </label>
          <label className="invoice-currency-filter">
            <span>الترتيب</span>
            <select className="form-input" value={sortOrder} onChange={(event) => setSortOrder(event.target.value as typeof sortOrder)}>
              <option value="newest">الأحدث أولاً</option>
              <option value="oldest">الأقدم أولاً</option>
              <option value="highest">الأعلى مبلغاً</option>
            </select>
          </label>
          <div className="inline-search">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالمرجع أو الاسم أو المبلغ..." aria-label="البحث في الحركات" />
          </div>
        </div>

        {transactions.length === 0 ? (
          <EmptyState
            title={search || filter !== 'all' || dateFrom || dateTo ? 'لا توجد حركات مطابقة' : 'لا توجد حركات في هذا الحساب'}
            description={search || filter !== 'all' || dateFrom || dateTo ? 'غيّر كلمات البحث أو نطاق التاريخ أو نوع العملية.' : 'أضف أول إيراد أو مصروف أو إيداع لتبدأ متابعة الحساب.'}
            action={filter === 'all' && !search && !dateFrom && !dateTo ? <Button onClick={() => openCreate()}><Plus size={16} /> إضافة عملية</Button> : undefined}
          />
        ) : (
          <>
            <div className="tx-mobile-list">
              {transactions.map((transaction) => {
                const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
                const reversed = wasReversed(transaction)
                const editable = canDeleteTransaction(transaction)
                const hint = linkedHint(transaction)
                return (
                  <article key={transaction.id} className={`tx-mobile-card ${reversed ? 'transaction-row-reversed' : ''}`}>
                    <div className="tx-mobile-top">
                      <span className={`kind-chip ${delta > 0 ? 'kind-in' : delta < 0 ? 'kind-out' : ''}`}>
                        {delta > 0 ? <ArrowDownLeft size={14} /> : delta < 0 ? <ArrowUpRight size={14} /> : <Paperclip size={14} />}
                        {kindLabels[transaction.kind]}
                      </span>
                      <strong className={`tx-mobile-amount ${delta > 0 ? 'text-green' : delta < 0 ? 'text-amber' : ''}`}>
                        {delta > 0 ? '+' : delta < 0 ? '−' : ''}
                        {formatMoney(transaction.amount, transaction.currency ?? currency, data.settings.numberFormat)}
                      </strong>
                    </div>
                    <div className="tx-mobile-body">
                      <strong>{transaction.description || transaction.category || 'عملية مالية'}</strong>
                      <small>
                        {formatDate(`${transaction.date}T${transaction.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}
                        {transaction.personName ? ` · ${transaction.personName}` : ''}
                        {transaction.note ? ` · ${transaction.note}` : ''}
                      </small>
                    </div>
                    <div className="tx-mobile-actions">
                      {editable && (
                        <>
                          <button type="button" className="tx-action-btn" onClick={() => openEdit(transaction)}>
                            <Pencil size={14} /> تعديل
                          </button>
                          <button type="button" className="tx-action-btn is-danger" onClick={() => { setError(''); setDeleteTarget(transaction) }}>
                            <Trash2 size={14} /> حذف
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="tx-action-btn"
                        disabled={actionBusyId === transaction.id}
                        onClick={() => void handleShareTx(transaction)}
                      >
                        <Share2 size={14} /> مشاركة
                      </button>
                      <button
                        type="button"
                        className="tx-action-btn"
                        disabled={actionBusyId === transaction.id}
                        onClick={() => void handlePdfTx(transaction)}
                      >
                        <FileText size={14} /> PDF
                      </button>
                      {canReverse(transaction) && (
                        <button type="button" className="tx-action-btn" onClick={() => { setError(''); setReverseTarget(transaction) }}>
                          <Undo2 size={14} /> عكس
                        </button>
                      )}
                      {hint && <span className="tx-link-hint">{hint}</span>}
                      {reversed && <span className="tx-link-hint">تم العكس</span>}
                    </div>
                  </article>
                )
              })}
            </div>

            <div className="data-table-wrap tx-desktop-table">
              <table className="data-table transactions-table">
                <thead>
                  <tr>
                    <th>التاريخ والوقت</th>
                    <th>نوع العملية</th>
                    <th>التفاصيل والمرجع</th>
                    <th>الحساب المقابل</th>
                    <th>طريقة الدفع</th>
                    <th>المبلغ</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => {
                    const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
                    const reversed = wasReversed(transaction)
                    const editable = canDeleteTransaction(transaction)
                    const hint = linkedHint(transaction)
                    return (
                      <tr key={transaction.id} className={reversed ? 'transaction-row-reversed' : ''}>
                        <td>{formatDate(`${transaction.date}T${transaction.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</td>
                        <td>
                          <span className={`kind-chip ${delta > 0 ? 'kind-in' : delta < 0 ? 'kind-out' : ''}`}>
                            {delta > 0 ? <ArrowDownLeft size={14} /> : delta < 0 ? <ArrowUpRight size={14} /> : <Paperclip size={14} />}
                            {kindLabels[transaction.kind]}
                          </span>
                          {reversed && <small className="table-subtext">معكوسة بقيد تصحيحي</small>}
                        </td>
                        <td>
                          <strong>{transaction.description || transaction.category || 'عملية مالية'}</strong>
                          {transaction.reference && <small className="table-subtext" dir="ltr">{transaction.reference}</small>}
                          {transaction.personName && <small className="table-subtext">{transaction.personName}</small>}
                          {transaction.note && <small className="table-subtext">{transaction.note}</small>}
                          {transaction.attachments.length > 0 && <small className="table-subtext"><Paperclip size={12} /> {transaction.attachments.length} مرفق</small>}
                        </td>
                        <td>{data.accounts.find((account) => account.id === transaction.relatedAccountId)?.name ?? '—'}</td>
                        <td>{transaction.method === 'cash' ? 'نقداً' : transaction.method === 'transfer' ? 'تحويل' : 'آجل'}</td>
                        <td>
                          <strong className={delta > 0 ? 'text-green' : delta < 0 ? 'text-amber' : ''}>
                            {delta > 0 ? '+' : delta < 0 ? '−' : ''}
                            {formatMoney(transaction.amount, transaction.currency ?? currency, data.settings.numberFormat)}
                          </strong>
                        </td>
                        <td>
                          <div className="table-actions">
                            {editable && (
                              <>
                                <IconButton label="تعديل الحركة" onClick={() => openEdit(transaction)}>
                                  <Pencil size={15} />
                                </IconButton>
                                <IconButton label="حذف السجل" onClick={() => { setError(''); setDeleteTarget(transaction) }}>
                                  <Trash2 size={15} />
                                </IconButton>
                              </>
                            )}
                            <IconButton label="مشاركة العملية" onClick={() => void handleShareTx(transaction)} disabled={actionBusyId === transaction.id}>
                              <Share2 size={15} />
                            </IconButton>
                            <IconButton label="طباعة / تصدير PDF" onClick={() => void handlePdfTx(transaction)} disabled={actionBusyId === transaction.id}>
                              <FileText size={15} />
                            </IconButton>
                            {canReverse(transaction) && (
                              <IconButton label="تصحيح بعكس الحركة بقيد معاكس" onClick={() => { setError(''); setReverseTarget(transaction) }}>
                                <Undo2 size={15} />
                              </IconButton>
                            )}
                            {hint && <span className="tx-link-hint">{hint}</span>}
                            {reversed && <small className="table-subtext">تم العكس</small>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      <Modal open={formOpen} onClose={closeForm} title={editing ? 'تعديل السند' : 'حركة جديدة'} wide>
        <form className="form-stack tx-sheet-form" onSubmit={(event) => void saveTransaction(event)}>
          {/* Clean Pill Selector for Transaction Kind (matching Screenshot 4) */}
          <div className="tx-pill-group" role="group" aria-label="نوع الحركة">
            {([
              ['income', 'دخل'],
              ['expense', 'مصروف'],
              ['remittance-in', 'استلام مبلغ'],
              ['remittance-out', 'دفع مبلغ'],
              ['deposit', 'إضافة رصيد'],
              ['withdrawal', 'خصم رصيد'],
              ['correction', 'تسوية'],
              ['note', 'ملاحظة'],
              ['other', 'أخرى'],
            ] as const).map(([itemKind, label]) => (
              <button
                key={itemKind}
                type="button"
                className={`tx-pill-btn ${kind === itemKind ? 'is-active' : ''}`}
                onClick={() => {
                  setKind(itemKind)
                  setCategory(
                    itemKind === 'income'
                      ? data.settings.incomeCategories[0] ?? ''
                      : itemKind === 'expense'
                        ? data.settings.expenseCategories[0] ?? ''
                        : itemKind === 'correction'
                          ? 'قيد تصحيحي'
                          : '',
                  )
                  if (itemKind === 'correction' && direction === 'none') setDirection('in')
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {(kind === 'other' || kind === 'correction') && (
            <div className="tx-pill-group" role="group" aria-label="اتجاه الأثر">
              <button type="button" className={`tx-pill-btn ${direction === 'in' ? 'is-active' : ''}`} onClick={() => setDirection('in')}>
                زيادة الرصيد (+)
              </button>
              <button type="button" className={`tx-pill-btn ${direction === 'out' ? 'is-active' : ''}`} onClick={() => setDirection('out')}>
                نقصان الرصيد (−)
              </button>
            </div>
          )}

          {/* Amount input prominent & clean */}
          {kind !== 'note' ? (
            <Field label={`المبلغ (${currency === 'YER' ? 'ر.ي' : currency})`}>
              <input
                className="form-input tx-amount-input"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0"
                required
              />
              <AmountWordsHint value={amount} currency={currency} />
            </Field>
          ) : (
            <Field label={`مبلغ مرتبط (اختياري · ${currency === 'YER' ? 'ر.ي' : currency})`}>
              <input
                className="form-input tx-amount-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0"
              />
              <AmountWordsHint value={amount} currency={currency} />
            </Field>
          )}

          {/* Account pills */}
          <div className="tx-field-block">
            <span className="tx-field-label">الحساب</span>
            <div className="tx-pill-group" role="group" aria-label="اختر الحساب">
              {activeAccounts.map((account) => {
                const shortCur = account.currency === 'YER' ? 'ر.ي' : account.currency === 'SAR' ? 'ر.س' : account.currency === 'USD' ? '$' : account.currency
                return (
                  <button
                    key={account.id}
                    type="button"
                    className={`tx-pill-btn ${accountId === account.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setAccountId(account.id)
                      setCurrencyCode(accountCurrencies(account).includes(currency) ? currency : account.currency)
                    }}
                  >
                    {account.name} · {shortCur}
                  </button>
                )
              })}
            </div>
          </div>

          {currencies.length > 1 && (
            <div className="tx-field-block">
              <span className="tx-field-label">العملة</span>
              <div className="tx-pill-group">
                {currencies.map((item) => (
                  <button key={item} type="button" className={`tx-pill-btn ${currency === item ? 'is-active' : ''}`} onClick={() => setCurrencyCode(item)}>
                    {item === 'YER' ? 'ر.ي' : item === 'SAR' ? 'ر.س' : item === 'USD' ? '$' : item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Category pills */}
          <div className="tx-field-block">
            <span className="tx-field-label">التصنيف</span>
            <div className="tx-pill-group" role="group" aria-label="اختر التصنيف">
              {Array.from(
                new Set(
                  kind === 'income' || kind === 'deposit' || kind === 'remittance-in'
                    ? [...data.settings.incomeCategories, 'مبيعات', 'راتب', 'حوالة', 'أخرى']
                    : [...data.settings.expenseCategories, 'طعام', 'مواصلات', 'فواتير', 'أخرى'],
                ),
              )
                .slice(0, 6)
                .map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`tx-pill-btn ${category === cat ? 'is-active' : ''}`}
                    onClick={() => setCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
            </div>
          </div>

          <Field label="البيان">
            <input
              className="form-input"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="لأي شيء هذه الحركة؟"
              maxLength={160}
              required={kind === 'note'}
            />
          </Field>

          <Field label="ملاحظات">
            <input
              className="form-input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              placeholder="ملاحظة إضافية (اختياري)"
            />
          </Field>

          <div className="form-grid-two">
            <Field label="التاريخ">
              <input className="form-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </Field>
            <Field label="الوقت">
              <input className="form-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} required />
            </Field>
          </div>

          {/* Collapsible extras so the main sheet stays super calm and clean like Screenshot 4 */}
          <button
            type="button"
            className="tx-extras-toggle"
            onClick={() => setExtrasOpen((open) => !open)}
          >
            <span>تفاصيل إضافية (شخص، طريقة الدفع، مرفقات)</span>
            <ChevronDown size={16} className={extrasOpen ? 'is-rotated' : ''} />
          </button>

          {extrasOpen && (
            <div className="tx-extras-body">
              <div className="form-grid-two">
                <Field label="طريقة الدفع">
                  <select className="form-input" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
                    <option value="cash">نقداً</option>
                    <option value="transfer">تحويل</option>
                    <option value="credit">آجل</option>
                  </select>
                </Field>
                <Field label="الشخص المرتبط (اختياري)">
                  <PersonPicker
                    data={data}
                    value={personName}
                    selectedPersonId={selectedPersonId}
                    onChange={({ name, personId }) => {
                      setPersonName(name)
                      setSelectedPersonId(personId ?? '')
                    }}
                  />
                </Field>
              </div>
              <Field label="مرفقات (صور أو PDF)" hint="حتى 8 مرفقات، 5 ميجابايت لكل ملف.">
                <input className="form-input file-input" type="file" multiple accept="image/*,application/pdf" onChange={(event) => void addAttachments(event.target.files)} />
              </Field>
              {attachments.length > 0 && (
                <div className="note-attachment-editor">
                  {attachments.map((attachment) => (
                    <div key={attachment.id}>
                      <Paperclip size={15} />
                      <span>{attachment.name}</span>
                      <button type="button" onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}>إزالة</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {duplicateWarning && (
            <div className="duplicate-warning" role="alert">
              <strong>تنبيه: توجد عملية مشابهة</strong>
              <span>هناك سجل بنفس الحساب والنوع والمبلغ والتاريخ والوقت والبيان.</span>
              <div>
                <Button variant="outline" onClick={() => setDuplicateWarning(false)}>مراجعة البيانات</Button>
                <Button type="button" disabled={busy} onClick={() => void saveTransaction(undefined, true)}>{busy ? 'جارٍ الحفظ...' : 'تسجيل رغم التشابه'}</Button>
              </div>
            </div>
          )}
          {savedBanner && <div className="batch-success-banner" role="status"><CheckCircle2 size={16} /><span>{savedBanner}</span></div>}
          {error && <div className="form-error" role="alert">{error}</div>}
          {!duplicateWarning && (
            <div className="tx-submit-stack">
              <button type="submit" className="tx-primary-submit" disabled={busy || activeAccounts.length === 0}>
                {busy ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'قيد السند'}
              </button>
              <div className="tx-secondary-actions">
                <Button variant="outline" onClick={closeForm}>رجوع</Button>
                {!editing && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || activeAccounts.length === 0}
                    onClick={() => void saveTransaction(undefined, false, true)}
                  >
                    حفظ وإضافة أخرى
                  </Button>
                )}
                {editing && canDeleteTransaction(editing) && (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() => {
                      const target = editing
                      setFormOpen(false)
                      setError('')
                      setDeleteTarget(target)
                    }}
                  >
                    <Trash2 size={15} /> حذف
                  </Button>
                )}
              </div>
              {editing && (
                <div className="tx-modal-share-bar">
                  <button
                    type="button"
                    className="op-detail-action-btn"
                    disabled={actionBusyId === editing.id}
                    onClick={() => void handleShareTx(editing)}
                  >
                    <Share2 size={15} /> مشاركة العملية
                  </button>
                  <button
                    type="button"
                    className="op-detail-action-btn"
                    disabled={actionBusyId === editing.id}
                    onClick={() => void handlePdfTx(editing)}
                  >
                    <FileText size={15} /> تصدير PDF
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>

      <Modal open={!!reverseTarget} onClose={() => setReverseTarget(null)} title="عكس العملية بقيد تصحيحي">
        {reverseTarget && (
          <div className="form-stack">
            <p className="confirm-copy">سيُحتفظ بالسجل الأصلي ويُنشأ قيد معاكس واضح للحركة <strong>{reverseTarget.description || kindLabels[reverseTarget.kind]}</strong> بمبلغ {formatMoney(reverseTarget.amount, reverseTarget.currency ?? currency, data.settings.numberFormat)}. لا يمكن التراجع عن العكس.</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setReverseTarget(null)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void confirmReverse()} disabled={busy}>{busy ? 'جارٍ إنشاء القيد...' : 'تأكيد القيد التصحيحي'}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="حذف السجل المالي">
        {deleteTarget && (
          <div className="form-stack">
            <p className="confirm-copy">سيُحذف سجل <strong>{deleteTarget.description || deleteTarget.personName || kindLabels[deleteTarget.kind]}</strong> بمبلغ {formatMoney(deleteTarget.amount, deleteTarget.currency ?? currency, data.settings.numberFormat)} نهائياً، وسيُحدّث رصيد الحساب.</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void confirmDelete()} disabled={busy}>{busy ? 'جارٍ الحذف...' : 'حذف السجل'}</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={clearModalOpen} onClose={() => setClearModalOpen(false)} title="تصفير العمليات والأرصدة">
        <div className="form-stack">
          <p className="confirm-copy">اختر نطاق التصفير المطلوب. لا يمكن التراجع بعد التأكيد.</p>
          <div className="reset-options-list">
            <label className={`reset-option-card ${clearScope === 'account' ? 'is-selected' : ''}`}>
              <input
                type="radio"
                name="clear-scope"
                checked={clearScope === 'account'}
                onChange={() => setClearScope('account')}
              />
              <span>
                <strong>تصفير عمليات «{selectedAccount?.name ?? 'الحساب الحالي'}» فقط</strong>
                <small>يحذف حركات هذا الحساب ويُرجع رصيده الافتتاحي إلى صفر.</small>
              </span>
            </label>
            <label className={`reset-option-card ${clearScope === 'all' ? 'is-selected' : ''}`}>
              <input
                type="radio"
                name="clear-scope"
                checked={clearScope === 'all'}
                onChange={() => setClearScope('all')}
              />
              <span>
                <strong>تصفير جميع العمليات والديون والفواتير والأرصدة</strong>
                <small>يبدأ كل الحسابات والأشخاص من الصفر مع الاحتفاظ بالإعدادات وأسماء الحسابات.</small>
              </span>
            </label>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <Button variant="outline" onClick={() => setClearModalOpen(false)}>إلغاء</Button>
            <Button variant="danger" onClick={() => void confirmClearOperations()} disabled={busy}>
              <RotateCcw size={15} /> {busy ? 'جارٍ التصفير...' : 'تأكيد التصفير'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function localTime() {
  const date = new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
