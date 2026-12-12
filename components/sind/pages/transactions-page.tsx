'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft, ArrowUpRight, CalendarRange, CheckCircle2, Download, Layers, Paperclip, Pencil,
  Plus, Printer, Search, Trash2, Undo2, WalletCards,
} from 'lucide-react'
import type { Attachment, CashDirection, Person, Transaction, TransactionKind, VaultData } from '@/lib/sind/types'
import {
  accountBalance, accountCurrencies, formatDate, formatMoney, generateReferenceCode,
  localIsoDate, newId, normalizeArabicText, periodMovement, roundMoney,
  transactionCurrency, transactionDelta,
} from '@/lib/sind/calculations'
import { exportExcel, fileToAttachment, localToday, printDocument } from '@/lib/sind/browser'
import { PersonPicker } from '../person-picker'
import { AmountWordsHint, Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel } from '../ui'

const kindLabels: Record<TransactionKind, string> = {
  income: 'إيراد', expense: 'مصروف', 'remittance-in': 'حوالة واردة', 'remittance-out': 'حوالة صادرة',
  'transfer-in': 'تحويل مستلم', 'transfer-out': 'تحويل مرسل', 'debt-out': 'دين مستحق لي', 'debt-in': 'دين مستحق عليّ',
  'repayment-in': 'تسديد وارد', 'repayment-out': 'تسديد صادر', deposit: 'إيداع', withdrawal: 'سحب',
  note: 'ملاحظة مالية', other: 'عملية أخرى', fee: 'رسوم', correction: 'قيد تصحيحي',
}

const entryKinds: TransactionKind[] = ['income', 'expense', 'remittance-in', 'remittance-out', 'deposit', 'withdrawal', 'correction', 'note', 'other']

export function TransactionsPage({ data, onSave, onReverse, onDelete, onOpenBatchEntry, initialPerson, onInitialPersonUsed, initialAccountId, onInitialAccountUsed, editRequest, onEditRequestHandled, createRequestId, onCreateRequestHandled }: {
  data: VaultData
  onSave: (transaction: Transaction, editId?: string) => Promise<void>
  onReverse: (transactionId: string) => Promise<void>
  onDelete: (transactionId: string) => Promise<void>
  onOpenBatchEntry?: () => void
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
  const [busy, setBusy] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState(false)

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

  function openCreate(person?: Person | null, explicitAccountId?: string) {
    setEditing(null)
    setKind(person ? 'expense' : 'income')
    setDirection(person ? 'out' : 'in')
    setAmount('')
    setDate(localToday())
    setTime(localTime())
    setCategory(person ? data.settings.expenseCategories[0] ?? '' : data.settings.incomeCategories[0] ?? '')
    setDescription('')
    setNote('')
    setMethod('cash')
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
    setFormOpen(true)
  }

  useEffect(() => {
    if (initialAccountId && activeAccounts.some((acc) => acc.id === initialAccountId)) {
      const target = activeAccounts.find((acc) => acc.id === initialAccountId)!
      setAccountId(target.id)
      setCurrencyCode(target.currency)
      if (createRequestId) {
        openCreate(initialPerson, target.id)
      }
      onInitialAccountUsed?.()
    } else if (initialPerson) {
      openCreate(initialPerson)
      onInitialPersonUsed()
    } else if (createRequestId) {
      openCreate()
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

  return (
    <div className="page-content">
      <PageHeading
        eyebrow="السجل المالي الموحد"
        title="الحركات المالية"
        description="سجل الإيرادات والمصروفات والإيداعات والسحوبات والحوالات والقيود المرتبطة بالحساب برقم مرجعي موثق."
        action={
          <div className="heading-actions">
            {onOpenBatchEntry && (
              <Button variant="secondary" onClick={onOpenBatchEntry}><Layers size={16} /> تسجيل متعدد وجرد</Button>
            )}
            <Button variant="outline" onClick={printDocument} disabled={!transactions.length}><Printer size={16} /> طباعة / PDF</Button>
            <Button variant="outline" onClick={exportCurrent} disabled={!transactions.length}><Download size={16} /> Excel</Button>
            <Button onClick={() => openCreate()}><Plus size={17} /> إضافة عملية</Button>
          </div>
        }
      />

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
          <div className="data-table-wrap">
            <table className="data-table transactions-table">
              <thead>
                <tr>
                  <th>التاريخ والوقت</th>
                  <th>نوع العملية</th>
                  <th>التفاصيل والمرجع</th>
                  <th>الحساب المقابل</th>
                  <th>طريقة الدفع</th>
                  <th>المبلغ</th>
                  <th><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((transaction) => {
                  const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
                  const reversed = wasReversed(transaction)
                  const editable = canDeleteTransaction(transaction)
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
                          {canReverse(transaction) && (
                            <IconButton label="تصحيح بعكس الحركة بقيد معاكس" onClick={() => { setError(''); setReverseTarget(transaction) }}>
                              <Undo2 size={15} />
                            </IconButton>
                          )}
                          {reversed && <small className="table-subtext">تم العكس</small>}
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

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل سجل مالي' : 'إضافة سجل مالي'} wide>
        <form className="form-stack" onSubmit={(event) => void saveTransaction(event)}>
          <div className="form-grid-two">
            <Field label="نوع العملية">
              <select
                className="form-input"
                value={kind}
                onChange={(event) => {
                  const nextKind = event.target.value as TransactionKind
                  setKind(nextKind)
                  setCategory(
                    nextKind === 'income'
                      ? data.settings.incomeCategories[0] ?? ''
                      : nextKind === 'expense'
                      ? data.settings.expenseCategories[0] ?? ''
                      : nextKind === 'correction'
                      ? 'قيد تصحيحي'
                      : '',
                  )
                  if (nextKind === 'correction' && direction === 'none') setDirection('in')
                }}
              >
                {entryKinds.map((item) => <option value={item} key={item}>{kindLabels[item]}</option>)}
              </select>
            </Field>
            <Field label="الحساب">
              <select
                className="form-input"
                value={accountId}
                onChange={(event) => {
                  const nextAccount = activeAccounts.find((account) => account.id === event.target.value)
                  setAccountId(event.target.value)
                  setCurrencyCode(nextAccount && accountCurrencies(nextAccount).includes(currency) ? currency : nextAccount?.currency ?? data.settings.defaultCurrency)
                }}
              >
                {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {accountCurrencies(account).join(' / ')}</option>)}
              </select>
            </Field>
          </div>
          {currencies.length > 1 && (
            <Field label="عملة العملية">
              <select className="form-input" value={currency} onChange={(event) => setCurrencyCode(event.target.value)}>
                {currencies.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          )}
          {(kind === 'other' || kind === 'correction') && (
            <Field label={kind === 'correction' ? 'اتجاه التسوية والتصحيح' : 'أثر العملية على الرصيد'}>
              <select className="form-input" value={direction} onChange={(event) => setDirection(event.target.value as CashDirection)}>
                <option value="in">{kind === 'correction' ? 'تسوية بالزيادة (+)' : 'زيادة الرصيد'}</option>
                <option value="out">{kind === 'correction' ? 'تسوية بالنقصان (−)' : 'نقصان الرصيد'}</option>
                {kind === 'other' && <option value="none">لا تؤثر على الرصيد</option>}
              </select>
            </Field>
          )}
          {kind !== 'note' && (
            <Field label={`المبلغ · ${currency}`}>
              <input className="form-input" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required />
              <AmountWordsHint value={amount} currency={currency} />
            </Field>
          )}
          {kind === 'note' && (
            <Field label={`مبلغ مرتبط (اختياري) · ${currency}`}>
              <input className="form-input" type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" />
              <AmountWordsHint value={amount} currency={currency} />
            </Field>
          )}
          <div className="form-grid-three">
            <Field label="التاريخ"><input className="form-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
            <Field label="الوقت"><input className="form-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} required /></Field>
            <Field label="التصنيف">
              <input className="form-input" list="transaction-category-options" value={category} onChange={(event) => setCategory(event.target.value)} maxLength={60} placeholder="اختر أو اكتب" />
              <datalist id="transaction-category-options">{Array.from(new Set([...data.settings.incomeCategories, ...data.settings.expenseCategories])).map((item) => <option value={item} key={item} />)}</datalist>
            </Field>
          </div>
          <Field label="الاسم أو البيان"><input className="form-input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="مثال: فاتورة الكهرباء أو حوالة واردة" maxLength={160} required={kind === 'note'} /></Field>
          <Field label="ملاحظات"><textarea className="form-input form-textarea" rows={2} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="معلومة إضافية أو مرجع العملية" /></Field>
          <div className="form-grid-two">
            <Field label="طريقة الدفع">
              <select className="form-input" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
                <option value="cash">نقداً</option>
                <option value="transfer">تحويل</option>
                <option value="credit">آجل</option>
              </select>
            </Field>
            <Field label="الشخص المرتبط (اختياري)" hint="تظهر الاقتراحات الذكية أثناء الكتابة وتمنع التكرار العشوائي.">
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
          <Field label="مرفقات (صور أو PDF)" hint="حتى 8 مرفقات، 5 ميجابايت لكل ملف."><input className="form-input file-input" type="file" multiple accept="image/*,application/pdf" onChange={(event) => void addAttachments(event.target.files)} /></Field>
          {attachments.length > 0 && <div className="note-attachment-editor">{attachments.map((attachment) => <div key={attachment.id}><Paperclip size={15} /><span>{attachment.name}</span><button type="button" onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}>إزالة</button></div>)}</div>}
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
            <div className="modal-actions modal-actions-wrap">
              <Button variant="outline" onClick={() => setFormOpen(false)}>إغلاق</Button>
              {!editing && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || activeAccounts.length === 0}
                  onClick={() => void saveTransaction(undefined, false, true)}
                >
                  {busy ? 'جارٍ الحفظ...' : 'حفظ وإضافة أخرى'}
                </Button>
              )}
              <Button type="submit" disabled={busy || activeAccounts.length === 0}>{busy ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'حفظ وإغلاق'}</Button>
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
    </div>
  )
}

function localTime() {
  const date = new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
