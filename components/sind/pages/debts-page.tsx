'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Archive, ArrowDownLeft, ArrowUpRight, CalendarClock, CalendarRange, CheckCircle2, CircleDollarSign,
  FileText, Layers, Pencil, Plus, Printer, RotateCcw, Search, Trash2, Undo2, WalletCards,
} from 'lucide-react'
import type { Debt, DebtPayment, Person, Transaction, VaultData } from '@/lib/sind/types'
import {
  accountCurrencies, accountCurrency, debtStatus, debtTotals, directionLabel,
  formatDate, formatMoney, newId, normalizeArabicText, remainingDebt, roundMoney,
} from '@/lib/sind/calculations'
import { fileToAttachment, localToday, printDocument } from '@/lib/sind/browser'
import { PersonPicker } from '../person-picker'
import { AmountWordsHint, BrandMark, Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel, StatCard, StatusBadge } from '../ui'

export function DebtsPage({
  data,
  onCreateDebt,
  onUpdateDebt,
  onDeleteDebt,
  onAddPayment,
  onReverseDebt,
  onReversePayment,
  onArchiveDebt,
  onOpenBatchEntry,
  initialPerson,
  onInitialPersonUsed,
  initialDebtId,
  onInitialDebtUsed,
  createRequestId,
  onCreateRequestHandled,
}: {
  data: VaultData
  onCreateDebt: (debt: Debt, transaction: Transaction) => Promise<void>
  onUpdateDebt: (debt: Debt) => Promise<void>
  onDeleteDebt?: (debtId: string) => Promise<void>
  onAddPayment: (debtId: string, payment: DebtPayment, transaction: Transaction) => Promise<void>
  onReverseDebt: (debtId: string) => Promise<void>
  onReversePayment: (debtId: string, paymentId: string) => Promise<void>
  onArchiveDebt: (debtId: string, archived: boolean) => Promise<void>
  onOpenBatchEntry?: () => void
  initialPerson?: Person | null
  onInitialPersonUsed: () => void
  initialDebtId: string
  onInitialDebtUsed: () => void
  createRequestId: number
  onCreateRequestHandled: (id: number) => void
}) {
  const [filter, setFilter] = useState<'all' | 'receivable' | 'payable' | 'overdue' | 'paid' | 'archived'>('all')
  const [currencyFilter, setCurrencyFilter] = useState(data.settings.defaultCurrency)
  const [debtAccountId, setDebtAccountId] = useState(data.accounts.find((account) => !account.archived)?.id ?? '')
  const [debtCurrency, setDebtCurrency] = useState(data.accounts.find((account) => !account.archived)?.currency ?? data.settings.defaultCurrency)
  const [paymentAccountId, setPaymentAccountId] = useState('')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [paymentDebt, setPaymentDebt] = useState<Debt | null>(null)
  const [detailDebt, setDetailDebt] = useState<Debt | null>(null)
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Debt | null>(null)
  const [printDebt, setPrintDebt] = useState<Debt | null>(null)
  const [printVoucher, setPrintVoucher] = useState<{ debt: Debt; payment: DebtPayment } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [savedBanner, setSavedBanner] = useState('')
  const [direction, setDirection] = useState<'receivable' | 'payable'>('receivable')
  const [personName, setPersonName] = useState('')
  const [selectedPersonId, setSelectedPersonId] = useState<string | undefined>(undefined)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(localToday())
  const [time, setTime] = useState(localTime())
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [attachment, setAttachment] = useState<Debt['attachments'][number] | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(localToday())
  const [paymentTime, setPaymentTime] = useState(localTime())
  const [paymentNote, setPaymentNote] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editTime, setEditTime] = useState('12:00')
  const [editDueDate, setEditDueDate] = useState('')
  const [editNote, setEditNote] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editDirection, setEditDirection] = useState<'receivable' | 'payable'>('receivable')
  const [editAccountId, setEditAccountId] = useState('')
  const [editCurrency, setEditCurrency] = useState('')

  const activeAccounts = data.accounts.filter((account) => !account.archived).sort((a, b) => a.order - b.order)
  const availableCurrencies = Array.from(
    new Set([...data.accounts.flatMap(accountCurrencies), ...data.debts.map((debt) => debt.currency ?? accountCurrency(data, debt.accountId))]),
  )
  const selectedDebtAccount = activeAccounts.find((account) => account.id === debtAccountId)
  const totals = debtTotals(data, currencyFilter)

  const debts = useMemo(() => {
    const term = normalizeArabicText(search)
    return data.debts
      .filter((debt) => {
        const status = debtStatus(debt)
        const matchesCurrency = (debt.currency ?? accountCurrency(data, debt.accountId)) === currencyFilter
        const matchesFilter =
          filter === 'archived'
            ? Boolean(debt.archived)
            : !debt.archived &&
              (filter === 'all' ||
                (filter === 'overdue'
                  ? status === 'overdue'
                  : filter === 'paid'
                  ? status === 'paid'
                  : debt.direction === filter))
        const matchesSearch =
          !term ||
          normalizeArabicText(`${debt.personName} ${debt.note} ${debt.originalAmount} ${debt.date} ${debt.dueDate}`).includes(term)
        const matchesDates = (!dateFrom || debt.date >= dateFrom) && (!dateTo || debt.date <= dateTo)
        return matchesCurrency && matchesFilter && matchesSearch && matchesDates
      })
      .sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`))
  }, [data, data.debts, filter, search, currencyFilter, dateFrom, dateTo])

  function openCreate(person?: Person) {
    setEditingDebt(null)
    setDirection('receivable')
    setPersonName(person?.name ?? '')
    setSelectedPersonId(person?.id)
    setAmount('')
    setDate(localToday())
    setTime(localTime())
    const preferredCurrency = person?.currency ?? data.settings.defaultCurrency
    const preferredAccount =
      activeAccounts.find((account) => accountCurrencies(account).includes(preferredCurrency)) ?? activeAccounts[0]
    setDebtAccountId(preferredAccount?.id ?? '')
    setDebtCurrency(
      preferredAccount && accountCurrencies(preferredAccount).includes(preferredCurrency)
        ? preferredCurrency
        : preferredAccount?.currency ?? data.settings.defaultCurrency,
    )
    setDueDate('')
    setNote('')
    setAttachment(null)
    setError('')
    setSavedBanner('')
    setFormOpen(true)
  }

  useEffect(() => {
    if (initialPerson) {
      openCreate(initialPerson)
      onInitialPersonUsed()
    } else if (createRequestId) {
      openCreate()
    }
    if (createRequestId) onCreateRequestHandled(createRequestId)
    if (initialDebtId) {
      const matchingDebt = data.debts.find((debt) => debt.id === initialDebtId)
      if (matchingDebt) setDetailDebt(matchingDebt)
      onInitialDebtUsed()
    }
  }, [initialPerson?.id, createRequestId, initialDebtId])

  function openEdit(debt: Debt) {
    setEditingDebt(debt)
    setPersonName(debt.personName)
    setSelectedPersonId(debt.personId)
    setEditDate(debt.date)
    setEditTime(debt.time ?? '12:00')
    setEditDueDate(debt.dueDate)
    setEditNote(debt.note)
    setEditAmount(String(debt.originalAmount))
    setEditDirection(debt.direction)
    setEditAccountId(debt.accountId ?? data.accounts[0]?.id ?? '')
    setEditCurrency(debt.currency ?? accountCurrency(data, debt.accountId))
    setSavedBanner('')
    setError('')
  }

  async function saveDebt(event?: FormEvent<HTMLFormElement>, keepOpen = false) {
    event?.preventDefault()
    setError('')
    setSavedBanner('')
    const trimmedName = personName.trim()
    if (!trimmedName) {
      setError('أدخل اسم الشخص أو اختره من الاقتراحات.')
      return
    }
    const resolvedPerson =
      (selectedPersonId ? data.people.find((p) => p.id === selectedPersonId) : undefined) ??
      data.people.find((p) => normalizeArabicText(p.name) === normalizeArabicText(trimmedName))

    if (editingDebt) {
      const canEditFinancials = editingDebt.payments.length === 0 && !editingDebt.reversed
      const nextAmount = canEditFinancials ? Number(editAmount) : editingDebt.originalAmount
      if (canEditFinancials && (!Number.isFinite(nextAmount) || nextAmount <= 0 || nextAmount > 9_000_000_000_000)) {
        setError('أدخل مبلغاً أصلياً موجباً وصحيحاً.')
        return
      }
      const changed =
        trimmedName !== editingDebt.personName ||
        resolvedPerson?.id !== editingDebt.personId ||
        editDate !== editingDebt.date ||
        editTime !== (editingDebt.time ?? '12:00') ||
        editDueDate !== editingDebt.dueDate ||
        editNote.trim() !== editingDebt.note ||
        (canEditFinancials && (
          roundMoney(nextAmount) !== editingDebt.originalAmount ||
          editDirection !== editingDebt.direction ||
          editAccountId !== editingDebt.accountId ||
          editCurrency !== (editingDebt.currency ?? accountCurrency(data, editingDebt.accountId))
        ))
      const updated: Debt = {
        ...editingDebt,
        personName: resolvedPerson?.name ?? trimmedName,
        personId: resolvedPerson?.id,
        date: editDate,
        time: editTime,
        dueDate: editDueDate,
        note: editNote.trim(),
        originalAmount: canEditFinancials ? roundMoney(nextAmount) : editingDebt.originalAmount,
        direction: canEditFinancials ? editDirection : editingDebt.direction,
        accountId: canEditFinancials ? editAccountId : editingDebt.accountId,
        currency: canEditFinancials ? editCurrency : editingDebt.currency,
        updatedAt: new Date().toISOString(),
        history: changed
          ? [
              ...editingDebt.history,
              { id: newId(), action: 'تعديل بيانات الدين', date: new Date().toISOString(), detail: `تم تحديث بيانات الدين والتاريخ (${editDate}).` },
            ]
          : editingDebt.history,
      }
      setBusy(true)
      try {
        await onUpdateDebt(updated)
        setEditingDebt(null)
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'تعذر تحديث الدين.')
      } finally {
        setBusy(false)
      }
      return
    }

    const value = Number(amount)
    const account = activeAccounts.find((item) => item.id === debtAccountId)
    if (!account || !accountCurrencies(account).includes(debtCurrency)) {
      setError('اختر حساباً نشطاً يدعم عملة الدين.')
      return
    }
    if (!Number.isFinite(value) || value <= 0 || value > 9_000_000_000_000) {
      setError('أدخل مبلغاً موجباً وصحيحاً.')
      return
    }
    const now = new Date().toISOString()
    const debt: Debt = {
      id: newId(),
      personId: resolvedPerson?.id,
      accountId: account.id,
      currency: debtCurrency,
      personName: resolvedPerson?.name ?? trimmedName,
      direction,
      originalAmount: roundMoney(value),
      date,
      time,
      dueDate,
      note: note.trim(),
      attachments: attachment ? [attachment] : [],
      payments: [],
      history: [
        { id: newId(), action: 'إنشاء الدين', date: now, detail: `المبلغ الأصلي ${formatMoney(value, debtCurrency, data.settings.numberFormat)}.` },
      ],
      isOpeningBalance: false,
      archived: false,
      reversed: false,
      createdAt: now,
      updatedAt: now,
    }
    const transaction: Transaction = {
      id: newId(),
      kind: direction === 'receivable' ? 'debt-out' : 'debt-in',
      amount: debt.originalAmount,
      date,
      time,
      accountId: account.id,
      currency: debtCurrency,
      category: direction === 'receivable' ? 'إقراض' : 'اقتراض',
      description: direction === 'receivable' ? `إقراض ${debt.personName}` : `اقتراض من ${debt.personName}`,
      note: note.trim(),
      method: 'cash',
      personId: resolvedPerson?.id,
      personName: debt.personName,
      debtId: debt.id,
      attachments: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    }
    setBusy(true)
    try {
      await onCreateDebt(debt, transaction)
      if (currencyFilter !== debtCurrency) setCurrencyFilter(debtCurrency)
      if (keepOpen) {
        setAmount('')
        setPersonName('')
        setSelectedPersonId(undefined)
        setNote('')
        setAttachment(null)
        setTime(localTime())
        setSavedBanner(`تم تسجيل دين ${debt.personName} (${formatMoney(debt.originalAmount, debtCurrency, data.settings.numberFormat)}) بنجاح. أضف الدين التالي مباشرة.`)
      } else {
        setFormOpen(false)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ الدين.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDeleteDebt() {
    if (!deleteTarget || !onDeleteDebt) return
    setBusy(true)
    setError('')
    try {
      await onDeleteDebt(deleteTarget.id)
      setDeleteTarget(null)
      setDetailDebt(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حذف الدين.')
    } finally {
      setBusy(false)
    }
  }

  function openPayment(debt: Debt) {
    const currency = debt.currency ?? accountCurrency(data, debt.accountId)
    setPaymentDebt(debt)
    setError('')
    setPaymentAmount('')
    setPaymentDate(localToday())
    setPaymentTime(localTime())
    setPaymentAccountId(activeAccounts.find((account) => accountCurrencies(account).includes(currency))?.id ?? '')
    setPaymentNote('')
  }

  async function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!paymentDebt) return
    setError('')
    const value = Number(paymentAmount)
    const remaining = remainingDebt(paymentDebt)
    const currency = paymentDebt.currency ?? accountCurrency(data, paymentDebt.accountId)
    const account = activeAccounts.find((item) => item.id === paymentAccountId && accountCurrencies(item).includes(currency))
    if (!account) {
      setError('اختر حساباً نشطاً بعملة الدين لتسجيل التسديد.')
      return
    }
    if (!Number.isFinite(value) || value <= 0 || value > 9_000_000_000_000) {
      setError('أدخل مبلغاً موجباً وصحيحاً.')
      return
    }
    if (value > remaining) {
      setError('مبلغ السداد يتجاوز المبلغ المتبقي.')
      return
    }
    const now = new Date().toISOString()
    const transactionId = newId()
    const payment: DebtPayment = {
      id: newId(),
      amount: roundMoney(value),
      date: paymentDate,
      time: paymentTime,
      note: paymentNote.trim(),
      accountId: account.id,
      transactionId,
    }
    const transaction: Transaction = {
      id: transactionId,
      kind: paymentDebt.direction === 'receivable' ? 'repayment-in' : 'repayment-out',
      amount: payment.amount,
      date: paymentDate,
      time: paymentTime,
      accountId: account.id,
      currency,
      note: paymentNote.trim(),
      status: 'active',
      category: paymentDebt.direction === 'receivable' ? 'تحصيل دين' : 'سداد دين',
      description: paymentDebt.direction === 'receivable' ? `سداد من ${paymentDebt.personName}` : `سداد إلى ${paymentDebt.personName}`,
      method: 'cash',
      personId: paymentDebt.personId,
      personName: paymentDebt.personName,
      debtId: paymentDebt.id,
      attachments: [],
      createdAt: now,
      updatedAt: now,
    }
    setBusy(true)
    try {
      await onAddPayment(paymentDebt.id, payment, transaction)
      setPaymentDebt(null)
      setPaymentAmount('')
      setPaymentNote('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تسجيل السداد.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAttachment(file?: File) {
    if (!file) return
    try {
      setAttachment(await fileToAttachment(file))
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إرفاق الملف.')
    }
  }

  function triggerPrintDebt(debt: Debt) {
    setPrintVoucher(null)
    setPrintDebt(debt)
    printDocument()
  }

  function triggerPrintVoucher(debt: Debt, payment: DebtPayment) {
    setPrintDebt(null)
    setPrintVoucher({ debt, payment })
    printDocument()
  }

  const formModalOpen = formOpen || !!editingDebt
  const overdueCount = data.debts.filter((debt) => !debt.archived && debtStatus(debt) === 'overdue').length

  return (
    <div className="page-content">
      <PageHeading
        eyebrow="متابعة المستحقات"
        title="إدارة الديون والسداد"
        description="سجل دقيق للديون المستحقة لك وعليك، مع التسديدات الجزئية، سندات القبض والصرف، القيود العكسية، والأرشفة."
        action={
          <div className="heading-actions">
            {onOpenBatchEntry && <Button variant="secondary" onClick={onOpenBatchEntry}><Layers size={16} /> تسجيل متعدد وجرد</Button>}
            <Button onClick={() => openCreate()}><Plus size={17} /> تسجيل دين</Button>
          </div>
        }
      />

      <section className="stats-grid stats-grid-three">
        <StatCard label={`مستحق لي · ${currencyFilter}`} value={formatMoney(totals.receivable, currencyFilter, data.settings.numberFormat)} hint="المبلغ المتبقي على الآخرين بهذه العملة" icon={<ArrowDownLeft size={18} />} />
        <StatCard label={`مستحق عليّ · ${currencyFilter}`} value={formatMoney(totals.payable, currencyFilter, data.settings.numberFormat)} hint="المبلغ المتبقي للآخرين بهذه العملة" icon={<ArrowUpRight size={18} />} tone="amber" />
        <StatCard label="ديون متأخرة" value={String(overdueCount)} hint="تجاوزت تاريخ الاستحقاق" icon={<CalendarClock size={18} />} tone={overdueCount ? 'red' : 'blue'} />
      </section>

      <Panel className="debt-table-panel">
        <div className="table-toolbar">
          <div className="filter-pills" role="group" aria-label="تصفية الديون">
            {([
              ['all', 'الكل'],
              ['receivable', 'لي'],
              ['payable', 'عليّ'],
              ['overdue', 'متأخر'],
              ['paid', 'مسدد'],
              ['archived', 'المؤرشفة'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <Field label="العملة">
            <select className="form-input debt-currency-filter" value={currencyFilter} onChange={(event) => setCurrencyFilter(event.target.value)}>
              {availableCurrencies.map((currency) => (
                <option key={currency} value={currency}>{currency}</option>
              ))}
            </select>
          </Field>
          <label className="invoice-date-filter">
            <span><CalendarRange size={14} /> من</span>
            <input className="form-input numeric-input" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          </label>
          <label className="invoice-date-filter">
            <span>إلى</span>
            <input className="form-input numeric-input" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          </label>
          <div className="inline-search">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث بالاسم أو المبلغ..." aria-label="البحث في الديون" />
          </div>
        </div>

        {debts.length === 0 ? (
          <EmptyState
            title={search || filter !== 'all' ? 'لا توجد ديون مطابقة' : 'سجل الديون فارغ'}
            description={search || filter !== 'all' ? 'عدّل البحث أو اختر تصفية مختلفة.' : 'أضف ديناً مستحقاً لك أو عليك لبدء المتابعة.'}
            action={filter === 'all' && !search ? <Button onClick={() => openCreate()}><Plus size={16} /> تسجيل دين</Button> : undefined}
          />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table debts-table">
              <thead>
                <tr>
                  <th>الشخص</th>
                  <th>الحساب</th>
                  <th>الاتجاه</th>
                  <th>تاريخ الدين</th>
                  <th>الاستحقاق</th>
                  <th>الأصلي</th>
                  <th>المتبقي</th>
                  <th>الحالة</th>
                  <th><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {debts.map((debt) => {
                  const remaining = remainingDebt(debt)
                  const paid = Math.max(0, roundMoney(debt.originalAmount - remaining))
                  const status = debtStatus(debt)
                  return (
                    <tr key={debt.id} className={debt.reversed ? 'transaction-row-reversed' : ''}>
                      <td>
                        <button className="table-primary-link" type="button" onClick={() => setDetailDebt(debt)}>
                          <strong>{debt.personName}</strong>
                          {debt.isOpeningBalance && <small>رصيد افتتاحي</small>}
                        </button>
                      </td>
                      <td>
                        {data.accounts.find((account) => account.id === debt.accountId)?.name ?? '—'}
                        <small className="table-subtext">{debt.currency ?? accountCurrency(data, debt.accountId)}</small>
                      </td>
                      <td>
                        <StatusBadge tone={debt.direction === 'receivable' ? 'success' : 'warning'}>{directionLabel(debt.direction)}</StatusBadge>
                      </td>
                      <td>
                        {formatDate(`${debt.date}T${debt.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}
                      </td>
                      <td>{debt.dueDate ? formatDate(debt.dueDate) : '—'}</td>
                      <td>
                        {moneyForDebt(data, debt, debt.originalAmount)}
                        <small className="table-subtext">مدفوع {moneyForDebt(data, debt, paid)}</small>
                      </td>
                      <td>
                        <strong className={remaining > 0 ? 'text-green' : ''}>{moneyForDebt(data, debt, remaining)}</strong>
                      </td>
                      <td>
                        <StatusBadge
                          tone={status === 'paid' ? 'success' : status === 'overdue' ? 'danger' : status === 'reversed' ? 'neutral' : 'info'}
                        >
                          {status === 'paid' ? 'مسدد' : status === 'overdue' ? 'متأخر' : status === 'reversed' ? 'معكوس' : 'نشط'}
                        </StatusBadge>
                      </td>
                      <td>
                        <div className="table-actions">
                          <IconButton label={`عرض دين ${debt.personName}`} onClick={() => setDetailDebt(debt)}>
                            <FileText size={16} />
                          </IconButton>
                          <IconButton label={`تعديل دين ${debt.personName}`} onClick={() => openEdit(debt)}>
                            <Pencil size={15} />
                          </IconButton>
                          {remaining > 0 && !debt.reversed && (
                            <IconButton label={`تسجيل سداد ${debt.personName}`} onClick={() => openPayment(debt)}>
                              <WalletCards size={16} />
                            </IconButton>
                          )}
                          {onDeleteDebt && !debt.reversed && debt.payments.length === 0 && (
                            <IconButton label={`حذف دين ${debt.personName}`} onClick={() => { setError(''); setDeleteTarget(debt) }}>
                              <Trash2 size={15} />
                            </IconButton>
                          )}
                          {(status === 'paid' || status === 'reversed') && (
                            <IconButton
                              label={debt.archived ? 'استعادة الدين' : 'أرشفة الدين المغلق'}
                              onClick={() => void onArchiveDebt(debt.id, !debt.archived)}
                            >
                              {debt.archived ? <RotateCcw size={15} /> : <Archive size={15} />}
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

      <Modal open={formModalOpen} onClose={() => { setFormOpen(false); setEditingDebt(null); setError('') }} title={editingDebt ? 'تعديل بيانات الدين' : 'تسجيل دين جديد'}>
        <form className="form-stack" onSubmit={saveDebt}>
          {!editingDebt && (
            <div className="segmented-control" role="group" aria-label="اتجاه الدين">
              <button type="button" className={direction === 'receivable' ? 'segment-active' : ''} onClick={() => setDirection('receivable')}>
                <ArrowDownLeft size={16} /> دين لي
              </button>
              <button type="button" className={direction === 'payable' ? 'segment-active' : ''} onClick={() => setDirection('payable')}>
                <ArrowUpRight size={16} /> دين عليّ
              </button>
            </div>
          )}

          <Field label="الشخص المرتبط">
            <PersonPicker
              data={data}
              value={personName}
              selectedPersonId={selectedPersonId}
              onChange={({ name, personId }) => {
                setPersonName(name)
                setSelectedPersonId(personId)
              }}
              placeholder="ابحث بالاسم أو الهاتف أو اكتب اسماً جديداً"
              required
            />
          </Field>

          {!editingDebt && (
            <>
              <Field label="الحساب النقدي المرتبط">
                <select
                  className="form-input"
                  value={debtAccountId}
                  onChange={(event) => {
                    const nextAccount = activeAccounts.find((account) => account.id === event.target.value)
                    setDebtAccountId(event.target.value)
                    setDebtCurrency(
                      nextAccount && accountCurrencies(nextAccount).includes(debtCurrency)
                        ? debtCurrency
                        : nextAccount?.currency ?? data.settings.defaultCurrency,
                    )
                  }}
                  required
                >
                  {activeAccounts.map((account) => (
                    <option value={account.id} key={account.id}>
                      {account.name} · {accountCurrencies(account).join(' / ')}
                    </option>
                  ))}
                </select>
                <span className="field-hint">سيُسجل أثر الدين في هذا الحساب فقط.</span>
              </Field>
              {selectedDebtAccount && accountCurrencies(selectedDebtAccount).length > 1 && (
                <Field label="عملة الدين">
                  <select className="form-input" value={debtCurrency} onChange={(event) => setDebtCurrency(event.target.value)}>
                    {accountCurrencies(selectedDebtAccount).map((currency) => (
                      <option key={currency} value={currency}>{currency}</option>
                    ))}
                  </select>
                </Field>
              )}
            </>
          )}

          {editingDebt ? (
            <>
              <div className="form-grid-two">
                <Field label="اتجاه الدين">
                  <select
                    className="form-input"
                    value={editDirection}
                    disabled={editingDebt.payments.length > 0 || Boolean(editingDebt.reversed)}
                    onChange={(event) => setEditDirection(event.target.value as 'receivable' | 'payable')}
                  >
                    <option value="receivable">مستحق لي (أقرضت)</option>
                    <option value="payable">مستحق عليّ (اقترضت)</option>
                  </select>
                </Field>
                <Field label="الحساب النقدي المرتبط">
                  <select
                    className="form-input"
                    value={editAccountId}
                    disabled={editingDebt.payments.length > 0 || Boolean(editingDebt.reversed)}
                    onChange={(event) => {
                      const nextAcc = activeAccounts.find((a) => a.id === event.target.value)
                      setEditAccountId(event.target.value)
                      if (nextAcc && !accountCurrencies(nextAcc).includes(editCurrency)) {
                        setEditCurrency(nextAcc.currency)
                      }
                    }}
                  >
                    {activeAccounts.map((account) => (
                      <option key={account.id} value={account.id}>{account.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label={`المبلغ الأصلي (${editCurrency})`}>
                <input
                  className="form-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editAmount}
                  disabled={editingDebt.payments.length > 0 || Boolean(editingDebt.reversed)}
                  onChange={(event) => setEditAmount(event.target.value)}
                  required
                />
                <AmountWordsHint value={editAmount} currency={editCurrency} />
              </Field>
              <div className="form-grid-three">
                <Field label="تاريخ الدين">
                  <input className="form-input numeric-input" type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} required />
                </Field>
                <Field label="وقت الدين">
                  <input className="form-input numeric-input" type="time" dir="ltr" value={editTime} onChange={(event) => setEditTime(event.target.value)} required />
                </Field>
                <Field label="تاريخ الاستحقاق">
                  <input className="form-input numeric-input" type="date" value={editDueDate} onChange={(event) => setEditDueDate(event.target.value)} />
                </Field>
              </div>
              <Field label="ملاحظات الدين">
                <textarea className="form-input form-textarea" value={editNote} onChange={(event) => setEditNote(event.target.value)} rows={3} maxLength={500} />
              </Field>
            </>
          ) : (
            <>
              <Field label={`المبلغ · ${debtCurrency}`}>
                <input className="form-input" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required />
                <AmountWordsHint value={amount} currency={debtCurrency} />
              </Field>
              <div className="form-grid-three">
                <Field label="تاريخ الدين"><input className="form-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
                <Field label="وقت الدين"><input className="form-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} required /></Field>
                <Field label="تاريخ الاستحقاق"><input className="form-input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
              </div>
              <Field label="ملاحظات">
                <textarea className="form-input form-textarea" value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={500} />
              </Field>
              <Field label="مرفق (صورة أو PDF)">
                <input className="form-input file-input" type="file" accept="image/*,application/pdf" onChange={(event) => handleAttachment(event.target.files?.[0])} />
                <span className="field-hint">حد الملف 5 ميجابايت. يُحفظ المرفق مشفراً مع بياناتك.</span>
              </Field>
              {attachment && (
                <div className="attachment-chip">
                  {attachment.name}
                  <button type="button" onClick={() => setAttachment(null)}>إزالة</button>
                </div>
              )}
            </>
          )}
          {savedBanner && <div className="batch-success-banner" role="status"><CheckCircle2 size={16} /><span>{savedBanner}</span></div>}
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions modal-actions-wrap">
            <Button variant="outline" onClick={() => { setFormOpen(false); setEditingDebt(null) }}>إغلاق</Button>
            {!editingDebt && (
              <Button type="button" variant="secondary" disabled={busy} onClick={() => void saveDebt(undefined, true)}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ وتسجيل دين آخر'}
              </Button>
            )}
            <Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : editingDebt ? 'حفظ التعديلات' : 'تسجيل وإغلاق'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!paymentDebt} onClose={() => setPaymentDebt(null)} title="تسجيل دفعة سداد">
        {paymentDebt && (
          <form className="form-stack" onSubmit={savePayment}>
            <div className="payment-context">
              <span className="summary-icon summary-icon-green"><WalletCards size={18} /></span>
              <div>
                <strong>{paymentDebt.personName}</strong>
                <span>المتبقي {moneyForDebt(data, paymentDebt, remainingDebt(paymentDebt))}</span>
              </div>
            </div>
            <Field label={`مبلغ السداد · ${paymentDebt.currency ?? accountCurrency(data, paymentDebt.accountId)}`}>
              <input className="form-input" type="number" min="0.01" max={remainingDebt(paymentDebt)} step="0.01" inputMode="decimal" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} placeholder="0.00" required />
              <AmountWordsHint value={paymentAmount} currency={paymentDebt.currency ?? accountCurrency(data, paymentDebt.accountId)} />
            </Field>
            <Field label="الحساب النقدي">
              <select className="form-input" value={paymentAccountId} onChange={(event) => setPaymentAccountId(event.target.value)} required>
                {data.accounts
                  .filter((account) => !account.archived && accountCurrencies(account).includes(paymentDebt.currency ?? accountCurrency(data, paymentDebt.accountId)))
                  .map((account) => (
                    <option value={account.id} key={account.id}>
                      {account.name} · {paymentDebt.currency ?? accountCurrency(data, paymentDebt.accountId)}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="form-grid-three">
              <Field label="تاريخ السداد"><input className="form-input" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></Field>
              <Field label="الوقت"><input className="form-input" type="time" value={paymentTime} onChange={(event) => setPaymentTime(event.target.value)} required /></Field>
              <Field label="طريقة الدفع"><select className="form-input" disabled><option>نقداً</option></select></Field>
            </div>
            <Field label="ملاحظة"><input className="form-input" value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} placeholder="اختياري" maxLength={200} /></Field>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setPaymentDebt(null)}>إلغاء</Button>
              <Button type="submit" disabled={busy}>{busy ? 'جارٍ التسجيل...' : 'تأكيد السداد'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!detailDebt} onClose={() => { setDetailDebt(null); setError('') }} title={detailDebt ? `تفاصيل دين ${detailDebt.personName}` : 'تفاصيل الدين'} wide>
        {detailDebt && (
          <>
            {error && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
            <DebtDetail
              data={data}
              debt={data.debts.find((item) => item.id === detailDebt.id) ?? detailDebt}
              busy={busy}
              onPay={() => {
                openPayment(data.debts.find((item) => item.id === detailDebt.id) ?? detailDebt)
                setDetailDebt(null)
              }}
              onEdit={() => {
                openEdit(data.debts.find((item) => item.id === detailDebt.id) ?? detailDebt)
                setDetailDebt(null)
              }}
              onPrint={() => triggerPrintDebt(data.debts.find((item) => item.id === detailDebt.id) ?? detailDebt)}
              onPrintVoucher={(payment) => triggerPrintVoucher(data.debts.find((item) => item.id === detailDebt.id) ?? detailDebt, payment)}
              onReverseDebt={async () => {
                setBusy(true)
                setError('')
                try {
                  await onReverseDebt(detailDebt.id)
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : 'تعذر عكس الدين.')
                } finally {
                  setBusy(false)
                }
              }}
              onReversePayment={async (paymentId) => {
                setBusy(true)
                setError('')
                try {
                  await onReversePayment(detailDebt.id, paymentId)
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : 'تعذر عكس الدفعة.')
                } finally {
                  setBusy(false)
                }
              }}
              onArchive={async (archived) => {
                setError('')
                try {
                  await onArchiveDebt(detailDebt.id, archived)
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : 'تعذر تحديث الأرشفة.')
                }
              }}
            />
          </>
        )}
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="حذف سجل الدين">
        {deleteTarget && (
          <div className="form-stack">
            <p className="confirm-copy">سيُحذف دين <strong>{deleteTarget.personName}</strong> بمبلغ {moneyForDebt(data, deleteTarget, deleteTarget.originalAmount)} نهائياً مع تحديث الحساب النقدي.</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void confirmDeleteDebt()} disabled={busy}>{busy ? 'جارٍ الحذف...' : 'حذف نهائي'}</Button>
            </div>
          </div>
        )}
      </Modal>

      <div className={`print-only ${printDebt || printVoucher ? 'print-only-active' : ''}`} aria-hidden="true">
        {printDebt && <DebtPrint data={data} debt={printDebt} />}
        {printVoucher && <PaymentVoucherPrint data={data} debt={printVoucher.debt} payment={printVoucher.payment} />}
      </div>
    </div>
  )
}

function moneyForDebt(data: VaultData, debt: Debt, amount: number) {
  return formatMoney(amount, debt.currency ?? accountCurrency(data, debt.accountId), data.settings.numberFormat)
}

function localTime() {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

function DebtDetail({
  data,
  debt,
  busy,
  onPay,
  onEdit,
  onPrint,
  onPrintVoucher,
  onReverseDebt,
  onReversePayment,
  onArchive,
}: {
  data: VaultData
  debt: Debt
  busy: boolean
  onPay: () => void
  onEdit: () => void
  onPrint: () => void
  onPrintVoucher: (payment: DebtPayment) => void
  onReverseDebt: () => Promise<void>
  onReversePayment: (paymentId: string) => Promise<void>
  onArchive: (archived: boolean) => Promise<void>
}) {
  const status = debtStatus(debt)
  const remaining = remainingDebt(debt)
  const paid = Math.max(0, roundMoney(debt.originalAmount - remaining))
  const hasActivePayments = debt.payments.some((p) => !p.reversed)

  return (
    <div className="debt-detail">
      <div className="detail-toolbar">
        <StatusBadge tone={status === 'paid' ? 'success' : status === 'overdue' ? 'danger' : status === 'reversed' ? 'neutral' : 'info'}>
          {status === 'paid' ? 'مسدد بالكامل' : status === 'overdue' ? 'متأخر' : status === 'reversed' ? 'معكوس بقيد عكسي' : 'نشط'}
        </StatusBadge>
        <div className="detail-toolbar-actions">
          {remaining > 0 && !debt.reversed && (
            <Button size="sm" onClick={onPay}><WalletCards size={15} /> تسجيل سداد</Button>
          )}
          <Button variant="outline" size="sm" onClick={onEdit}><Pencil size={14} /> تعديل</Button>
          <Button variant="outline" size="sm" onClick={onPrint}><Printer size={15} /> طباعة الكشف</Button>
          {!debt.reversed && !hasActivePayments && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void onReverseDebt()}>
              <Undo2 size={15} /> قيد عكسي للدين
            </Button>
          )}
          {(status === 'paid' || status === 'reversed') && (
            <Button variant="outline" size="sm" onClick={() => void onArchive(!debt.archived)}>
              {debt.archived ? <RotateCcw size={15} /> : <Archive size={15} />}
              {debt.archived ? 'استعادة' : 'أرشفة'}
            </Button>
          )}
        </div>
      </div>

      <div className="debt-detail-stats">
        <div><span>المبلغ الأصلي</span><strong>{moneyForDebt(data, debt, debt.originalAmount)}</strong></div>
        <div><span>المسدد</span><strong>{moneyForDebt(data, debt, paid)}</strong></div>
        <div><span>المتبقي</span><strong className="text-green">{moneyForDebt(data, debt, remaining)}</strong></div>
        <div><span>تاريخ الاستحقاق</span><strong>{debt.dueDate ? formatDate(debt.dueDate) : 'غير محدد'}</strong></div>
      </div>

      {debt.note && <p className="statement-note">{debt.note}</p>}

      {debt.attachments.length > 0 && (
        <div className="attachment-list">
          {debt.attachments.map((attachment) => (
            <a key={attachment.id} href={attachment.dataUrl} download={attachment.name} target="_blank" rel="noreferrer">
              <FileText size={16} />{attachment.name}
            </a>
          ))}
        </div>
      )}

      <Panel title="دفعات التسديد وسنداتها" className="statement-ledger">
        {debt.payments.length === 0 ? (
          <EmptyState title="لا توجد دفعات سداد بعد" description="عند تسجيل دفعة جزئية أو كاملة سيظهر سجلها وسندها هنا." />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>البيان</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {debt.payments.map((payment) => (
                  <tr key={payment.id} className={payment.reversed ? 'transaction-row-reversed' : ''}>
                    <td>{formatDate(`${payment.date}T${payment.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</td>
                    <td>{payment.note || 'دفعة تسديد'}</td>
                    <td><strong>{moneyForDebt(data, debt, payment.amount)}</strong></td>
                    <td><StatusBadge tone={payment.reversed ? 'neutral' : 'success'}>{payment.reversed ? 'معكوسة' : 'مؤكدة'}</StatusBadge></td>
                    <td>
                      <div className="table-actions">
                        <IconButton label="طباعة سند الدفعة" onClick={() => onPrintVoucher(payment)}>
                          <Printer size={15} />
                        </IconButton>
                        {!payment.reversed && !debt.reversed && (
                          <IconButton label="عكس الدفعة بقيد تصحيحي" disabled={busy} onClick={() => void onReversePayment(payment.id)}>
                            <Undo2 size={15} />
                          </IconButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="سجل التدقيق والتعديلات" className="statement-ledger">
        {debt.history.length === 0 ? (
          <EmptyState title="لا يوجد سجل تعديلات" description="توثّق جميع العمليات هنا." />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead><tr><th>التاريخ</th><th>الإجراء</th><th>التفاصيل</th></tr></thead>
              <tbody>
                {debt.history.slice().reverse().map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDate(entry.date, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</td>
                    <td><StatusBadge tone="neutral">{entry.action}</StatusBadge></td>
                    <td>{entry.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

function DebtPrint({ data, debt }: { data: VaultData; debt: Debt }) {
  const orgName = data.settings.organizationName?.trim() || data.profile.displayName.trim() || 'مؤسسة سند'
  return (
    <article className="print-sheet" dir="rtl">
      <div className="print-brand">
        {data.settings.organizationLogo ? (
          <img className="invoice-org-logo" src={data.settings.organizationLogo} alt="" />
        ) : (
          <BrandMark />
        )}
        <strong>{orgName}</strong>
      </div>
      <h1>كشف دين</h1>
      <p>رقم السجل: {debt.id.slice(0, 8).toUpperCase()}</p>
      <div className="print-summary-grid">
        <div><span>الاسم</span><strong>{debt.personName}</strong></div>
        <div><span>اتجاه الدين</span><strong>{debt.direction === 'receivable' ? 'مستحق لي' : 'مستحق عليّ'}</strong></div>
        <div><span>تاريخ الدين</span><strong>{formatDate(debt.date)}</strong></div>
        <div><span>الاستحقاق</span><strong>{debt.dueDate ? formatDate(debt.dueDate) : 'غير محدد'}</strong></div>
        <div><span>المبلغ الأصلي</span><strong>{moneyForDebt(data, debt, debt.originalAmount)}</strong></div>
        <div><span>المتبقي</span><strong>{moneyForDebt(data, debt, remainingDebt(debt))}</strong></div>
      </div>
      {debt.note && <p className="print-note">{debt.note}</p>}
      <h2>التسديدات</h2>
      <table className="print-table">
        <thead><tr><th>التاريخ</th><th>ملاحظة</th><th>الحالة</th><th>المبلغ</th></tr></thead>
        <tbody>
          {debt.payments.map((payment) => (
            <tr key={payment.id}>
              <td>{formatDate(payment.date)}</td>
              <td>{payment.note || '—'}</td>
              <td>{payment.reversed ? 'معكوسة' : 'مؤكدة'}</td>
              <td>{moneyForDebt(data, debt, payment.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <footer className="print-footer">
        <span>تم إنشاء هذا الكشف محلياً بواسطة سند</span>
        <span>{formatDate(new Date().toISOString())}</span>
      </footer>
    </article>
  )
}

function PaymentVoucherPrint({ data, debt, payment }: { data: VaultData; debt: Debt; payment: DebtPayment }) {
  const orgName = data.settings.organizationName?.trim() || data.profile.displayName.trim() || 'مؤسسة سند'
  const voucherTitle = debt.direction === 'receivable' ? 'سند قبض سداد دين' : 'سند صرف سداد دين'
  return (
    <article className="print-sheet" dir="rtl">
      <div className="print-brand">
        {data.settings.organizationLogo ? (
          <img className="invoice-org-logo" src={data.settings.organizationLogo} alt="" />
        ) : (
          <BrandMark />
        )}
        <strong>{orgName}</strong>
      </div>
      <h1>{voucherTitle}</h1>
      <p>رقم السند: VCH-{payment.id.slice(0, 8).toUpperCase()}</p>
      <div className="print-summary-grid">
        <div><span>الطرف المقابل</span><strong>{debt.personName}</strong></div>
        <div><span>تاريخ السند</span><strong>{formatDate(`${payment.date}T${payment.time ?? '12:00'}`, { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</strong></div>
        <div><span>المبلغ المدفوع</span><strong>{moneyForDebt(data, debt, payment.amount)}</strong></div>
        <div><span>المتبقي على الدين</span><strong>{moneyForDebt(data, debt, remainingDebt(debt))}</strong></div>
      </div>
      {payment.note && <p className="statement-note">{payment.note}</p>}
      <footer className="print-footer">
        <span>{data.settings.organizationPhone || 'سند · وثيقة تسديد محلية'}</span>
        <span>{formatDate(new Date().toISOString())}</span>
      </footer>
    </article>
  )
}
