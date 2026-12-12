'use client'

import { useEffect, useMemo, useState, type CSSProperties, type DragEvent, type FormEvent } from 'react'
import {
  Archive, ArrowLeftRight, Check, Download, EyeOff, Plus, Printer, Search,
} from 'lucide-react'
import { CURRENCY_OPTIONS, type FinancialAccount, type FinancialAccountType, type Transaction, type VaultData } from '@/lib/sind/types'
import { ACCOUNT_PRESET_COLORS } from '@/lib/sind/colors'
import { accountBalance, accountCurrencies, accountMovement, accountOpeningBalance, formatDate, formatMoney, localIsoDate, newId, roundMoney, transactionCurrency, transactionDelta } from '@/lib/sind/calculations'
import { exportExcel, localToday, printDocument } from '@/lib/sind/browser'
import { AmountWordsHint, BrandMark, Button, EmptyState, Field, Modal, PageHeading, Panel, StatusBadge } from '../ui'
import { AccountCard } from './account-card'
import { AccountsCarousel } from './accounts-carousel'
import { AccountColorPicker } from './account-color-picker'

const accountTypeOptions: { value: FinancialAccountType; label: string }[] = [
  { value: 'cash', label: 'نقدي' },
  { value: 'box', label: 'صندوق' },
  { value: 'bank', label: 'بنك' },
  { value: 'wallet', label: 'محفظة إلكترونية' },
]

function currencyLabel(code: string) {
  const found = CURRENCY_OPTIONS.find((item) => item.code === code)
  return found ? `${found.name} · ${found.code}` : code
}

type AccountFormState = {
  id: string
  name: string
  type: FinancialAccountType
  currency: string
  currencies: string[]
  openingBalances: Record<string, string>
  color: string
  identifier: string
}

type TransferFormState = {
  fromAccountId: string
  toAccountId: string
  fromCurrency: string
  toCurrency: string
  amount: string
  exchangeRate: string
  fee: string
  date: string
  time: string
  description: string
}

export function FinancialAccountsPage({
  data,
  onSaveAccount,
  onReorder,
  onTransfer,
  onSaveAccountColor,
  onAddCustomColor,
  onRemoveCustomColor,
  editRequest,
  onEditRequestHandled,
  statementRequest,
  onStatementRequestHandled,
  transferRequestId,
  onTransferRequestHandled,
  transferFromRequest,
  onTransferFromRequestHandled,
  onQuickTransactionForAccount,
}: {
  data: VaultData
  onSaveAccount: (account: FinancialAccount) => Promise<void>
  onReorder: (fromId: string, toId: string) => Promise<void>
  onTransfer: (transactions: Transaction[]) => Promise<void>
  onSaveAccountColor: (account: FinancialAccount, color: string) => Promise<void>
  onAddCustomColor: (color: string) => Promise<void>
  onRemoveCustomColor: (color: string) => Promise<void>
  editRequest: { accountId: string; id: number } | null
  onEditRequestHandled: (id: number) => void
  statementRequest: { accountId: string; id: number } | null
  onStatementRequestHandled: (id: number) => void
  transferRequestId: number
  onTransferRequestHandled: (id: number) => void
  transferFromRequest?: { accountId: string; id: number } | null
  onTransferFromRequestHandled?: (id: number) => void
  onQuickTransactionForAccount?: (accountId: string) => void
}) {
  const [filter, setFilter] = useState<'all' | 'cash' | 'wallet' | 'hidden' | 'archived'>('all')
  const [search, setSearch] = useState('')
  const [accountForm, setAccountForm] = useState<AccountFormState | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [selectedAccountCurrency, setSelectedAccountCurrency] = useState('')
  const [customCurrencyCode, setCustomCurrencyCode] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [draggedId, setDraggedId] = useState('')
  const [quickColorTarget, setQuickColorTarget] = useState<FinancialAccount | null>(null)
  const [quickColorDraft, setQuickColorDraft] = useState('')
  const [transfer, setTransfer] = useState<TransferFormState>(() => emptyTransfer(data))
  const nowDate = localIsoDate(new Date())
  const sortedAccounts = useMemo(() => [...data.accounts].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)), [data.accounts])
  const activeAccounts = sortedAccounts.filter((account) => !account.archived)
  const filteredAccounts = sortedAccounts.filter((account) => {
    const term = search.trim().toLocaleLowerCase('ar')
    if (filter === 'archived' && !account.archived) return false
    if (filter === 'hidden' && (!account.hidden || account.archived)) return false
    if (filter === 'cash' && (account.type === 'wallet' || account.archived)) return false
    if (filter === 'wallet' && (account.type !== 'wallet' || account.archived)) return false
    return !term || `${account.name} ${account.identifier ?? ''} ${accountCurrencies(account).join(' ')}`.toLocaleLowerCase('ar').includes(term)
  })
  const activeBalances = useMemo(() => {
    const totals = new Map<string, number>()
    data.accounts.filter((account) => !account.archived).forEach((account) => accountCurrencies(account).forEach((currency) => {
      totals.set(currency, roundMoney((totals.get(currency) ?? 0) + accountBalance(data, account, currency)))
    }))
    return [...totals.entries()].map(([currency, balance]) => ({ currency, balance }))
  }, [data.accounts, data.transactions])
  const selectedAccount = data.accounts.find((account) => account.id === selectedAccountId) ?? null
  const selectedCurrency = selectedAccount && accountCurrencies(selectedAccount).includes(selectedAccountCurrency)
    ? selectedAccountCurrency
    : selectedAccount?.currency ?? data.settings.defaultCurrency
  const transferFromAccount = activeAccounts.find((account) => account.id === transfer.fromAccountId)
  const transferToAccount = activeAccounts.find((account) => account.id === transfer.toAccountId)
  const accountTransactions = data.transactions.filter((transaction) => transaction.status !== 'reversed' && (transaction.accountId ?? data.accounts[0]?.id) === selectedAccountId && transactionCurrency(data, transaction) === selectedCurrency)
    .sort((a, b) => `${b.date}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date}${a.time ?? ''}${a.createdAt}`))

  useEffect(() => {
    if (!editRequest) return
    const account = data.accounts.find((item) => item.id === editRequest.accountId)
    if (account) openEdit(account)
    onEditRequestHandled(editRequest.id)
  }, [editRequest?.id])

  useEffect(() => {
    if (!statementRequest) return
    if (data.accounts.some((account) => account.id === statementRequest.accountId)) setSelectedAccountId(statementRequest.accountId)
    onStatementRequestHandled(statementRequest.id)
  }, [statementRequest?.id])

  useEffect(() => {
    if (!transferRequestId) return
    openTransfer()
    onTransferRequestHandled(transferRequestId)
  }, [transferRequestId])

  useEffect(() => {
    if (!transferFromRequest) return
    openTransfer(transferFromRequest.accountId)
    onTransferFromRequestHandled?.(transferFromRequest.id)
  }, [transferFromRequest?.id])

  function emptyAccountForm(account?: FinancialAccount): AccountFormState {
    const currencies = account ? accountCurrencies(account) : [data.settings.defaultCurrency]
    return {
      id: account?.id ?? newId(),
      name: account?.name ?? '',
      type: account?.type ?? 'cash',
      currency: account?.currency ?? data.settings.defaultCurrency,
      currencies,
      openingBalances: Object.fromEntries(currencies.map((currency) => [currency, String(account ? accountOpeningBalance(account, currency) : 0)])),
      color: account?.color ?? ACCOUNT_PRESET_COLORS[0].value,
      identifier: account?.identifier ?? '',
    }
  }

  function openEdit(account: FinancialAccount) {
    setError('')
    setCustomCurrencyCode('')
    setAccountForm(emptyAccountForm(account))
  }

  function hasReferencesForCurrency(accountId: string, currency: string) {
    const account = data.accounts.find((item) => item.id === accountId)
    return data.transactions.some((transaction) => (transaction.accountId ?? data.accounts[0]?.id) === accountId && transactionCurrency(data, transaction) === currency) ||
      data.debts.some((debt) => debt.accountId === accountId && (debt.currency ?? account?.currency) === currency) ||
      data.invoices.some((invoice) => invoice.accountId === accountId && (invoice.currency ?? account?.currency) === currency)
  }

  function toggleAccountCurrency(currency: string) {
    if (!accountForm) return
    const selected = accountForm.currencies.includes(currency)
    if (selected) {
      if (accountForm.currencies.length <= 1) { setError('يجب أن يحتفظ الحساب بعملة واحدة على الأقل.'); return }
      if (hasReferencesForCurrency(accountForm.id, currency)) { setError(`لا يمكن إزالة ${currency} لوجود حركات مسجلة بها.`); return }
      if (Number(accountForm.openingBalances[currency] ?? 0) !== 0) { setError(`صفّر الرصيد الافتتاحي بعملة ${currency} قبل إزالتها.`); return }
      const currencies = accountForm.currencies.filter((item) => item !== currency)
      const openingBalances = { ...accountForm.openingBalances }
      delete openingBalances[currency]
      setAccountForm({ ...accountForm, currencies, openingBalances, currency: accountForm.currency === currency ? currencies[0] : accountForm.currency })
    } else {
      setAccountForm({ ...accountForm, currencies: [...accountForm.currencies, currency], openingBalances: { ...accountForm.openingBalances, [currency]: '0' } })
    }
    setError('')
  }

  function addCustomCurrency() {
    if (!accountForm) return
    const currency = customCurrencyCode.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) { setError('أدخل رمز عملة صحيحاً من ثلاثة أحرف، مثل SAR.'); return }
    if (accountForm.currencies.includes(currency)) { setError('هذه العملة مضافة بالفعل إلى الحساب.'); return }
    try { new Intl.NumberFormat('en', { style: 'currency', currency }) } catch { setError('رمز العملة غير مدعوم في هذا المتصفح.'); return }
    setAccountForm({ ...accountForm, currencies: [...accountForm.currencies, currency], openingBalances: { ...accountForm.openingBalances, [currency]: '0' } })
    setCustomCurrencyCode('')
    setError('')
  }

  function openTransfer(preferredFromId?: string) {
    setError('')
    const from = (preferredFromId ? activeAccounts.find((item) => item.id === preferredFromId) : undefined) ?? activeAccounts[0]
    const to = activeAccounts.find((item) => item.id !== from?.id) ?? activeAccounts[1]
    setTransfer({
      ...emptyTransfer(data),
      fromAccountId: from?.id ?? '',
      toAccountId: to?.id ?? '',
      fromCurrency: from?.currency ?? data.settings.defaultCurrency,
      toCurrency: to?.currency ?? data.settings.defaultCurrency,
    })
    setTransferOpen(true)
  }

  async function applyQuickGridColor() {
    if (!quickColorTarget || !quickColorDraft) return
    setSaving(true)
    try {
      await onSaveAccountColor(quickColorTarget, quickColorDraft)
      setQuickColorTarget(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحديث لون الحساب.')
    } finally {
      setSaving(false)
    }
  }

  function closeAccountForm() {
    setAccountForm(null)
    setError('')
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!accountForm) return
    setError('')
    const name = accountForm.name.trim()
    const currencies = Array.from(new Set(accountForm.currencies.map((currency) => currency.trim().toUpperCase()).filter(Boolean)))
    const primaryCurrency = currencies.includes(accountForm.currency) ? accountForm.currency : currencies[0] ?? data.settings.defaultCurrency
    if (name.length < 2 || name.length > 60) { setError('اكتب اسماً من حرفين إلى 60 حرفاً.'); return }
    if (!currencies.length || currencies.some((currency) => !/^[A-Z]{3}$/.test(currency))) { setError('أضف عملة واحدة على الأقل برمز صحيح من ثلاثة أحرف.'); return }
    if (data.accounts.some((account) => account.id !== accountForm.id && account.name.trim().toLocaleLowerCase('ar') === name.toLocaleLowerCase('ar') && !account.archived)) {
      setError('يوجد حساب نشط بهذا الاسم بالفعل.')
      return
    }
    const existing = data.accounts.find((account) => account.id === accountForm.id)
    const removedCurrencies = existing ? accountCurrencies(existing).filter((currency) => !currencies.includes(currency) && (hasReferencesForCurrency(existing.id, currency) || accountOpeningBalance(existing, currency) !== 0)) : []
    if (removedCurrencies.length) { setError(`لا يمكن إزالة ${removedCurrencies.join('، ')} لوجود رصيد أو حركات مسجلة بها.`); return }
    const parsedOpeningBalances = Object.fromEntries(currencies.map((currency) => [currency, Number(accountForm.openingBalances[currency] ?? 0)]))
    if (Object.values(parsedOpeningBalances).some((value) => !Number.isFinite(value) || Math.abs(value) > 9_000_000_000_000)) { setError('تحقق من الأرصدة الافتتاحية لكل عملة.'); return }
    const openingBalances = Object.fromEntries(currencies.map((currency) => [
      currency,
      hasReferencesForCurrency(accountForm.id, currency) ? (existing ? accountOpeningBalance(existing, currency) : 0) : roundMoney(parsedOpeningBalances[currency]),
    ]))
    const now = new Date().toISOString()
    const next: FinancialAccount = {
      id: accountForm.id,
      name,
      type: accountForm.type,
      currency: primaryCurrency,
      currencies,
      openingBalance: openingBalances[primaryCurrency] ?? 0,
      openingBalances,
      color: accountForm.color,
      identifier: accountForm.type === 'wallet' ? accountForm.identifier.trim() || undefined : undefined,
      order: existing?.order ?? Math.max(-1, ...data.accounts.map((account) => account.order)) + 1,
      hidden: existing?.hidden ?? false,
      archived: existing?.archived ?? false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    setSaving(true)
    try {
      await onSaveAccount(next)
      closeAccountForm()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ الحساب.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleHidden(account: FinancialAccount) {
    try { await onSaveAccount({ ...account, hidden: !account.hidden, updatedAt: new Date().toISOString() }) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر تحديث الحساب.') }
  }

  async function toggleArchived(account: FinancialAccount) {
    setError('')
    if (!account.archived && activeAccounts.length <= 1) { setError('احتفظ بحساب نشط واحد على الأقل.'); return }
    try { await onSaveAccount({ ...account, archived: !account.archived, updatedAt: new Date().toISOString() }) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر تحديث الحساب.') }
  }

  async function reorder(fromId: string, toId: string) {
    const fromIndex = activeAccounts.findIndex((account) => account.id === fromId)
    const toIndex = activeAccounts.findIndex((account) => account.id === toId)
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return
    try { await onReorder(fromId, toId) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حفظ ترتيب الحسابات.') }
  }

  function handleDragStart(event: DragEvent<HTMLElement>, accountId: string) {
    setDraggedId(accountId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', accountId)
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }

  function handleDrop(event: DragEvent<HTMLElement>, targetId: string) {
    event.preventDefault()
    const sourceId = event.dataTransfer.getData('text/plain') || draggedId
    setDraggedId('')
    void reorder(sourceId, targetId)
  }

  async function moveAccount(account: FinancialAccount, direction: -1 | 1) {
    const currentIndex = activeAccounts.findIndex((item) => item.id === account.id)
    const target = activeAccounts[currentIndex + direction]
    if (target) await reorder(account.id, target.id)
  }

  async function saveTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const from = data.accounts.find((account) => account.id === transfer.fromAccountId && !account.archived)
    const to = data.accounts.find((account) => account.id === transfer.toAccountId && !account.archived)
    const amount = Number(transfer.amount)
    const fee = Number(transfer.fee || 0)
    const exchangeRate = Number(transfer.exchangeRate)
    if (!from || !to) { setError('اختر الحساب المرسل والمستلم.'); return }
    if (from.id === to.id) { setError('اختر حسابين مختلفين للتحويل.') ; return }
    if (!accountCurrencies(from).includes(transfer.fromCurrency) || !accountCurrencies(to).includes(transfer.toCurrency)) { setError('اختر عملة متاحة في كل حساب.'); return }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 9_000_000_000_000) { setError('أدخل مبلغاً موجباً وصحيحاً.'); return }
    if (!Number.isFinite(fee) || fee < 0 || fee > 9_000_000_000_000) { setError('تحقق من رسوم التحويل.') ; return }
    if (transfer.fromCurrency !== transfer.toCurrency && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
      setError('أدخل سعر صرف صريحاً عند التحويل بين عملتين مختلفتين.')
      return
    }
    const received = transfer.fromCurrency === transfer.toCurrency ? roundMoney(amount) : roundMoney(amount * exchangeRate)
    if (received <= 0) { setError('قيمة المبلغ بعد التحويل غير صالحة.') ; return }
    const now = new Date().toISOString()
    const transferId = newId()
    const common = { date: transfer.date, time: transfer.time, transferId, method: 'transfer' as const, attachments: [], createdAt: now, updatedAt: now }
    const entries: Transaction[] = [
      { ...common, id: newId(), kind: 'transfer-out', amount: roundMoney(amount), accountId: from.id, relatedAccountId: to.id, currency: transfer.fromCurrency, exchangeRate: transfer.fromCurrency === transfer.toCurrency ? 1 : exchangeRate, category: 'تحويل داخلي', description: transfer.description.trim() || `تحويل إلى ${to.name}`, note: transfer.description.trim() },
      { ...common, id: newId(), kind: 'transfer-in', amount: received, accountId: to.id, relatedAccountId: from.id, currency: transfer.toCurrency, exchangeRate: transfer.fromCurrency === transfer.toCurrency ? 1 : exchangeRate, category: 'تحويل داخلي', description: transfer.description.trim() || `تحويل من ${from.name}`, note: transfer.description.trim() },
    ]
    if (fee > 0) entries.push({ ...common, id: newId(), kind: 'fee', amount: roundMoney(fee), accountId: from.id, relatedAccountId: to.id, currency: transfer.fromCurrency, category: 'رسوم تحويل', description: `رسوم تحويل إلى ${to.name}`, note: transfer.description.trim() })
    setSaving(true)
    try {
      await onTransfer(entries)
      setTransferOpen(false)
      setTransfer(emptyTransfer(data))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تنفيذ التحويل. لم يُخصم أي مبلغ.')
    } finally {
      setSaving(false)
    }
  }

  function exportStatement(account: FinancialAccount) {
    const rows = accountTransactions.map((transaction) => ({
      'التاريخ': transaction.date,
      'الوقت': transaction.time ?? '',
      'النوع': transactionLabel(transaction.kind),
      'البيان': transaction.description,
      'الحساب المقابل': data.accounts.find((item) => item.id === transaction.relatedAccountId)?.name ?? '',
      'المبلغ': transaction.amount,
      'العملة': transaction.currency ?? account.currency,
      'الرصيد بعد الحركة': runningBalanceFor(data, account, transaction, selectedCurrency),
      'ملاحظات': transaction.note ?? '',
    }))
    exportExcel(`sind-statement-${account.name}-${selectedCurrency}-${localToday()}`, 'كشف الحساب', rows)
  }

  const visibleAccountCount = activeAccounts.filter((account) => !account.hidden).length

  return <div className="page-content">
    {error && <div className="form-error" role="alert">{error}</div>}
    <AccountsCarousel
      accounts={activeAccounts}
      data={data}
      eyebrow="بطاقات سريعة"
      title="تبديل الحسابات بالسحب"
      subtitle={`${activeAccounts.length} حساب نشط · اسحب يميناً أو يساراً لسحب بيانات الحساب وتنفيذ العمليات مباشرة`}
      primaryActionLabel="حساب جديد"
      onPrimaryAction={() => { setError(''); setAccountForm(emptyAccountForm()) }}
      onStatement={(accountId) => setSelectedAccountId(accountId)}
      onEdit={(accountId) => {
        const account = data.accounts.find((item) => item.id === accountId)
        if (account) openEdit(account)
      }}
      onHide={(accountId) => {
        const account = data.accounts.find((item) => item.id === accountId)
        if (account) void toggleHidden(account)
      }}
      onReorder={(fromId, toId) => void reorder(fromId, toId)}
      onSaveAccountColor={onSaveAccountColor}
      onAddCustomColor={onAddCustomColor}
      onRemoveCustomColor={onRemoveCustomColor}
      onTransferFromAccount={(accountId) => openTransfer(accountId)}
      onQuickTransactionForAccount={onQuickTransactionForAccount}
    />

    <PageHeading
      eyebrow="إدارة الأموال"
      title="الحسابات والمحافظ"
      description="المبالغ الإجمالية، تبديل الحسابات بالسحب، التلوين المخصص، والتحويل المتوازن بين الحسابات."
      action={<div className="heading-actions"><Button variant="outline" onClick={() => openTransfer()} disabled={activeAccounts.length < 2}><ArrowLeftRight size={16} /> حوالة داخلية</Button><Button onClick={() => { setError(''); setAccountForm(emptyAccountForm()) }}><Plus size={17} /> حساب جديد</Button></div>}
    />

    <section className="balance-currency-strip" aria-label="المبالغ والأرصدة حسب العملة">
      <div className="balance-currency-copy"><span className="eyebrow">المبالغ والأرصدة</span><strong>أرصدة منفصلة حسب كل عملة دون دمج</strong></div>
      <div className="balance-currency-values">{activeBalances.map(({ currency, balance }) => <div key={currency}><small>{currency === 'YER' ? 'الريال اليمني' : currency}</small><strong>{formatMoney(balance, currency, data.settings.numberFormat)}</strong></div>)}</div>
    </section>
    <div className="account-management-toolbar">
      <div className="account-filter-pills" role="group" aria-label="تصفية الحسابات">
        {([['all', 'الكل'], ['cash', 'نقدي وصناديق'], ['wallet', 'المحافظ'], ['hidden', 'المخفية'], ['archived', 'المؤرشفة']] as const).map(([value, label]) => <button key={value} type="button" className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setFilter(value)}>{label}</button>)}
      </div>
      <label className="inline-search account-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="البحث في الحسابات" placeholder="ابحث باسم الحساب أو المعرف..." /></label>
    </div>
    <div className="account-count-row"><strong>{visibleAccountCount} حساب نشط</strong><span>{activeAccounts.length} نشط · {data.accounts.filter((account) => account.archived).length} مؤرشف</span></div>
    {filteredAccounts.length === 0 ? <Panel><EmptyState title="لا توجد حسابات مطابقة" description="غيّر التصفية أو أضف حساباً جديداً." action={filter === 'all' ? <Button onClick={() => setAccountForm(emptyAccountForm())}><Plus size={16} /> إضافة حساب</Button> : undefined} /></Panel> : <div className="account-management-grid">
      {filteredAccounts.map((account) => <div className={`account-management-item ${draggedId === account.id ? 'account-dragging' : ''}`} key={account.id}>
        <AccountCard
          account={account}
          data={data}
          onStatement={() => setSelectedAccountId(account.id)}
          onEdit={() => openEdit(account)}
          onColorPick={() => {
            setQuickColorTarget(account)
            setQuickColorDraft(account.color)
          }}
          onHide={() => void toggleHidden(account)}
          onMove={(direction) => void moveAccount(account, direction)}
          onDragStart={(event) => handleDragStart(event, account.id)}
          onDragOver={handleDragOver}
          onDrop={(event) => handleDrop(event, account.id)}
        />
        <div className="account-manager-actions">
          {account.hidden && !account.archived && <span><EyeOff size={14} /> مخفي عن الرئيسية</span>}
          {account.archived && <StatusBadge tone="neutral">مؤرشف</StatusBadge>}
          <button type="button" onClick={() => void toggleArchived(account)}><Archive size={14} />{account.archived ? 'إلغاء الأرشفة' : 'أرشفة الحساب'}</button>
        </div>
      </div>)}
    </div>}
    <Panel className="transfer-help-panel"><span className="transfer-help-icon"><ArrowLeftRight size={18} /></span><span><strong>الحوالات الداخلية لا تُحتسب إيراداً أو مصروفاً</strong><small>تُسجّل قيود الإرسال والاستلام معاً داخل حفظ واحد، وتُطلب قيمة صرف صريحة بين العملات.</small></span><Button variant="outline" onClick={() => openTransfer()} disabled={activeAccounts.length < 2}>إنشاء حوالة</Button></Panel>

    <Modal open={!!accountForm} onClose={closeAccountForm} title={data.accounts.some((account) => account.id === accountForm?.id) ? 'تعديل الحساب' : 'إضافة حساب جديد'}>
      {accountForm && <form className="form-stack" onSubmit={saveAccount}>
        <Field label="اسم الحساب"><input className="form-input" value={accountForm.name} onChange={(event) => setAccountForm({ ...accountForm, name: event.target.value })} maxLength={60} placeholder="مثال: صندوق المكتب أو محفظة جوال" required /></Field>
        <Field label="نوع الحساب"><select className="form-input" value={accountForm.type} onChange={(event) => setAccountForm({ ...accountForm, type: event.target.value as FinancialAccountType })}>{accountTypeOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
        <fieldset className="account-currency-field"><legend>العملات داخل هذا الحساب</legend><div className="account-currency-options">{CURRENCY_OPTIONS.map((item) => {
          const checked = accountForm.currencies.includes(item.code)
          const locked = checked && hasReferencesForCurrency(accountForm.id, item.code)
          return <label className="account-currency-option" key={item.code}><input type="checkbox" checked={checked} disabled={locked} onChange={() => toggleAccountCurrency(item.code)} /><span>{item.name}</span><small>{item.code}</small></label>
        })}{accountForm.currencies.filter((currency) => !CURRENCY_OPTIONS.some((item) => item.code === currency)).map((currency) => {
          const locked = hasReferencesForCurrency(accountForm.id, currency)
          return <label className="account-currency-option" key={currency}><input type="checkbox" checked disabled={locked} onChange={() => toggleAccountCurrency(currency)} /><span>عملة مخصصة</span><small>{currency}</small></label>
        })}</div><div className="form-grid-two"><Field label="إضافة رمز عملة" hint="أدخل رمزاً من ثلاثة أحرف، مثل SAR أو EGP."><div className="currency-code-add"><input className="form-input" dir="ltr" autoCapitalize="characters" value={customCurrencyCode} onChange={(event) => setCustomCurrencyCode(event.target.value)} maxLength={3} pattern="[A-Za-z]{3}" placeholder="USD" /><Button type="button" variant="outline" onClick={addCustomCurrency}>إضافة</Button></div></Field><Field label="العملة الافتراضية للحساب"><select className="form-input" value={accountForm.currency} onChange={(event) => setAccountForm({ ...accountForm, currency: event.target.value })}>{accountForm.currencies.map((currency) => <option key={currency} value={currency}>{currencyLabel(currency)}</option>)}</select></Field></div></fieldset>
        <div className="form-grid-two account-opening-balances">{accountForm.currencies.map((currency) => {
          const locked = hasReferencesForCurrency(accountForm.id, currency)
          const openingVal = accountForm.openingBalances[currency] ?? '0'
          return <Field key={currency} label={`الرصيد الافتتاحي · ${currency}`} hint={locked ? `لا يمكن تعديل رصيد ${currency} بعد تسجيل حركات بهذه العملة.` : 'رصيد تأسيسي مستقل لا يُسجل كإيراد.'}><input className="form-input" type="number" inputMode="decimal" step="0.01" value={openingVal} disabled={locked} onChange={(event) => setAccountForm({ ...accountForm, openingBalances: { ...accountForm.openingBalances, [currency]: event.target.value } })} /><AmountWordsHint value={openingVal} currency={currency} /></Field>
        })}</div>
        {accountForm.type === 'wallet' && <Field label="رقم أو معرّف المحفظة (اختياري)"><input className="form-input" dir="auto" value={accountForm.identifier} onChange={(event) => setAccountForm({ ...accountForm, identifier: event.target.value })} maxLength={80} placeholder="رقم المحفظة أو المعرّف" /></Field>}
        <AccountColorPicker
          value={accountForm.color}
          customColors={data.settings.customAccountColors}
          onChange={(color) => setAccountForm({ ...accountForm, color })}
          onAddCustomColor={(hex) => void onAddCustomColor(hex)}
          onRemoveCustomColor={(hex) => void onRemoveCustomColor(hex)}
          label="لون البطاقة (أو أضف لوناً مخصصاً)"
        />
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><Button variant="outline" onClick={closeAccountForm}>إلغاء</Button><Button type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ الحساب'}</Button></div>
      </form>}
    </Modal>

    <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="حوالة بين الحسابات" wide>
      <form className="form-stack" onSubmit={saveTransfer}>
        <div className="transfer-account-pair">
          <Field label="من الحساب"><select className="form-input" value={transfer.fromAccountId} onChange={(event) => { const account = activeAccounts.find((item) => item.id === event.target.value); setTransfer({ ...transfer, fromAccountId: event.target.value, fromCurrency: account?.currency ?? '' }) }}><option value="">اختر الحساب المرسل</option>{activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {accountCurrencies(account).join(' / ')}</option>)}</select></Field>
          <span className="transfer-pair-arrow"><ArrowLeftRight size={19} /></span>
          <Field label="إلى الحساب"><select className="form-input" value={transfer.toAccountId} onChange={(event) => { const account = activeAccounts.find((item) => item.id === event.target.value); setTransfer({ ...transfer, toAccountId: event.target.value, toCurrency: account?.currency ?? '' }) }}><option value="">اختر الحساب المستلم</option>{activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {accountCurrencies(account).join(' / ')}</option>)}</select></Field>
        </div>
        {(transferFromAccount || transferToAccount) && (
          <div className="form-grid-two">
            <div className="transfer-conversion-preview">
              <span>الرصيد الحالي في المرسل ({transferFromAccount?.name ?? '—'})</span>
              <strong dir="ltr">{transferFromAccount ? formatMoney(accountBalance(data, transferFromAccount, transfer.fromCurrency), transfer.fromCurrency, data.settings.numberFormat) : '—'}</strong>
            </div>
            <div className="transfer-conversion-preview">
              <span>الرصيد الحالي في المستلم ({transferToAccount?.name ?? '—'})</span>
              <strong dir="ltr">{transferToAccount ? formatMoney(accountBalance(data, transferToAccount, transfer.toCurrency), transfer.toCurrency, data.settings.numberFormat) : '—'}</strong>
            </div>
          </div>
        )}
        <div className="form-grid-two"><Field label="عملة الإرسال"><select className="form-input" value={transfer.fromCurrency} onChange={(event) => setTransfer({ ...transfer, fromCurrency: event.target.value })} required>{(transferFromAccount ? accountCurrencies(transferFromAccount) : []).map((currency) => <option key={currency} value={currency}>{currencyLabel(currency)}</option>)}</select></Field><Field label="عملة الاستلام"><select className="form-input" value={transfer.toCurrency} onChange={(event) => setTransfer({ ...transfer, toCurrency: event.target.value })} required>{(transferToAccount ? accountCurrencies(transferToAccount) : []).map((currency) => <option key={currency} value={currency}>{currencyLabel(currency)}</option>)}</select></Field></div>
        <div className="form-grid-two"><Field label={`المبلغ المرسل · ${transfer.fromCurrency}`}><input className="form-input" type="number" min="0.01" step="0.01" inputMode="decimal" value={transfer.amount} onChange={(event) => setTransfer({ ...transfer, amount: event.target.value })} required /><AmountWordsHint value={transfer.amount} currency={transfer.fromCurrency} /></Field><Field label={`رسوم التحويل · ${transfer.fromCurrency}`}><input className="form-input" type="number" min="0" step="0.01" inputMode="decimal" value={transfer.fee} onChange={(event) => setTransfer({ ...transfer, fee: event.target.value })} /><AmountWordsHint value={transfer.fee} currency={transfer.fromCurrency} /></Field></div>
        {transfer.fromAccountId && transfer.toAccountId && transfer.fromCurrency !== transfer.toCurrency && <div className="form-grid-two"><Field label={`سعر الصرف · 1 ${transfer.fromCurrency} = ? ${transfer.toCurrency}`}><input className="form-input" type="number" min="0.000001" step="0.000001" inputMode="decimal" value={transfer.exchangeRate} onChange={(event) => setTransfer({ ...transfer, exchangeRate: event.target.value })} required /></Field><div className="transfer-conversion-preview"><span>المبلغ المستلم المتوقع</span><strong>{formatMoney(roundMoney((Number(transfer.amount) || 0) * (Number(transfer.exchangeRate) || 0)), transfer.toCurrency, data.settings.numberFormat)}</strong><AmountWordsHint value={roundMoney((Number(transfer.amount) || 0) * (Number(transfer.exchangeRate) || 0))} currency={transfer.toCurrency} /></div></div>}
        <div className="form-grid-two"><Field label="التاريخ"><input className="form-input" type="date" value={transfer.date} onChange={(event) => setTransfer({ ...transfer, date: event.target.value })} required /></Field><Field label="الوقت"><input className="form-input" type="time" value={transfer.time} onChange={(event) => setTransfer({ ...transfer, time: event.target.value })} required /></Field></div>
        <Field label="البيان"><input className="form-input" value={transfer.description} onChange={(event) => setTransfer({ ...transfer, description: event.target.value })} maxLength={160} placeholder="سبب التحويل أو مرجعه" /></Field>
        <div className="transfer-atomic-note"><Check size={16} /><span>سيُحفظ قيد الخصم والإضافة والرسوم معاً. لا تُجمع العملات المختلفة في الرصيد الإجمالي.</span></div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><Button variant="outline" onClick={() => setTransferOpen(false)}>إلغاء</Button><Button type="submit" disabled={saving || activeAccounts.length < 2}>{saving ? 'جارٍ تسجيل الحوالة...' : 'تأكيد الحوالة'}</Button></div>
      </form>
    </Modal>

    <Modal open={!!quickColorTarget} onClose={() => setQuickColorTarget(null)} title={quickColorTarget ? `تخصيص لون · ${quickColorTarget.name}` : 'تخصيص لون الحساب'}>
      {quickColorTarget && (
        <div className="form-stack">
          <AccountColorPicker
            value={quickColorDraft}
            customColors={data.settings.customAccountColors}
            onChange={setQuickColorDraft}
            onAddCustomColor={(hex) => void onAddCustomColor(hex)}
            onRemoveCustomColor={(hex) => void onRemoveCustomColor(hex)}
            label="اختر لوناً جاهزاً أو أضف لونك الخاص"
          />
          <div className="modal-actions">
            <Button variant="outline" onClick={() => setQuickColorTarget(null)}>إلغاء</Button>
            <Button onClick={() => void applyQuickGridColor()} disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'اعتماد اللون'}</Button>
          </div>
        </div>
      )}
    </Modal>

    <Modal open={!!selectedAccount} onClose={() => setSelectedAccountId('')} title={selectedAccount ? `كشف حساب ${selectedAccount.name}` : 'كشف الحساب'} wide>
      {selectedAccount && <AccountStatement data={data} account={selectedAccount} currency={selectedCurrency} onCurrencyChange={setSelectedAccountCurrency} transactions={accountTransactions} onExport={() => exportStatement(selectedAccount)} onPrint={printDocument} />}
    </Modal>
    <div className={`print-only ${selectedAccount ? 'print-only-active' : ''}`} aria-hidden="true">{selectedAccount && <AccountStatementPrint data={data} account={selectedAccount} currency={selectedCurrency} transactions={accountTransactions} />}</div>
  </div>
}

function AccountStatement({ data, account, currency, onCurrencyChange, transactions, onExport, onPrint }: { data: VaultData; account: FinancialAccount; currency: string; onCurrencyChange: (currency: string) => void; transactions: Transaction[]; onExport: () => void; onPrint: () => void }) {
  const movement = accountMovement(data, account.id, '0000-01-01', '9999-12-31', currency)
  const openingBalance = accountOpeningBalance(account, currency)
  const availableCurrencies = accountCurrencies(account)
  return <div className="account-statement">
    {availableCurrencies.length > 1 && <div className="statement-currency-filter"><Field label="عملة كشف الحساب"><select className="form-input" value={currency} onChange={(event) => onCurrencyChange(event.target.value)}>{availableCurrencies.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field></div>}
    <div className="statement-summary-strip"><div><small>الرصيد الافتتاحي</small><strong>{formatMoney(openingBalance, currency, data.settings.numberFormat)}</strong></div><div><small>إجمالي الداخل</small><strong className="text-green">{formatMoney(movement.input, currency, data.settings.numberFormat)}</strong></div><div><small>إجمالي الخارج</small><strong className="text-amber">{formatMoney(movement.output, currency, data.settings.numberFormat)}</strong></div><div><small>الرصيد الحالي</small><strong>{formatMoney(accountBalance(data, account, currency), currency, data.settings.numberFormat)}</strong></div></div>
    <div className="account-statement-toolbar"><span>كشف كامل · {transactions.length} حركة · {currency === 'YER' ? 'الريال اليمني' : currency}</span><div><Button variant="outline" onClick={onPrint}><Printer size={15} /> طباعة / PDF</Button><Button variant="outline" onClick={onExport}><Download size={15} /> Excel</Button></div></div>
    {transactions.length === 0 ? <EmptyState title="لا توجد حركات لهذه العملة" description="يظهر الرصيد الافتتاحي هنا بشكل مستقل حتى تسجّل أول عملية." /> : <div className="data-table-wrap"><table className="data-table account-statement-table"><thead><tr><th>التاريخ والوقت</th><th>البيان</th><th>نوع الحركة</th><th>الحساب المقابل</th><th>المبلغ</th></tr></thead><tbody>{transactions.map((transaction) => {
      const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
      return <tr key={transaction.id}><td>{formatDate(`${transaction.date}T${transaction.time || '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</td><td><strong>{transaction.description || transaction.category || 'حركة مالية'}</strong>{transaction.note && <small className="table-subtext">{transaction.note}</small>}</td><td>{transactionLabel(transaction.kind)}</td><td>{data.accounts.find((item) => item.id === transaction.relatedAccountId)?.name ?? '—'}</td><td><strong className={delta > 0 ? 'text-green' : delta < 0 ? 'text-amber' : ''}>{delta > 0 ? '+' : delta < 0 ? '−' : ''}{formatMoney(transaction.amount, transaction.currency ?? currency, data.settings.numberFormat)}</strong></td></tr>
    })}</tbody></table></div>}
  </div>
}

function AccountStatementPrint({ data, account, currency, transactions }: { data: VaultData; account: FinancialAccount; currency: string; transactions: Transaction[] }) {
  const movement = accountMovement(data, account.id, '0000-01-01', '9999-12-31', currency)
  const openingBalance = accountOpeningBalance(account, currency)
  let runningBalance = openingBalance
  const ledgerRows = [...transactions].sort((a, b) => `${a.date}T${a.time ?? '00:00'}${a.createdAt}`.localeCompare(`${b.date}T${b.time ?? '00:00'}${b.createdAt}`)).map((transaction) => {
    const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
    runningBalance = roundMoney(runningBalance + delta)
    return { transaction, delta, amount: delta === 0 ? transaction.amount : Math.abs(delta), balance: runningBalance }
  })
  const numberFormat = data.settings.numberFormat

  return <article className="print-sheet account-print-sheet" dir="rtl">
    <div className="print-brand"><BrandMark /><strong>{data.profile.displayName.trim() || 'مؤسسة سند'}</strong></div>
    <p className="account-print-subtitle">سند · SANAD — سجل الحسابات والديون</p>
    <h1>كشف حساب كامل</h1>
    <p>الحساب: {account.name} · {currency}</p>
    <div className="print-summary-grid account-print-summary-grid"><div><span>الرصيد الافتتاحي</span><strong dir="ltr">{formatStatementMoney(openingBalance, currency, numberFormat)}</strong></div><div><span>إجمالي الداخل</span><strong dir="ltr">{formatStatementMoney(movement.input, currency, numberFormat)}</strong></div><div><span>إجمالي الخارج</span><strong dir="ltr">{formatStatementMoney(movement.output, currency, numberFormat)}</strong></div><div className="account-print-current-balance"><span>الرصيد الحالي</span><strong dir="ltr">{formatStatementMoney(accountBalance(data, account, currency), currency, numberFormat)}</strong></div></div>
    <p className="account-print-period">جميع الحركات المسجلة · {transactions.length} حركة</p>
    <table className="print-table account-print-table"><thead><tr><th>التاريخ والوقت</th><th>البيان</th><th>نوع الحركة</th><th>المبلغ</th><th>الرصيد بعد الحركة</th></tr></thead><tbody><tr className="account-print-opening-row"><td colSpan={3}>الرصيد الافتتاحي</td><td dir="ltr">{formatStatementMoney(openingBalance, currency, numberFormat)}</td><td dir="ltr">{formatStatementMoney(openingBalance, currency, numberFormat)}</td></tr>{ledgerRows.map(({ transaction, delta, amount, balance }) => <tr key={transaction.id}><td>{formatDate(`${transaction.date}T${transaction.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</td><td><strong>{transaction.description || transaction.category || 'حركة مالية'}</strong>{transaction.relatedAccountId && <small>الحساب المقابل: {data.accounts.find((item) => item.id === transaction.relatedAccountId)?.name ?? '—'}</small>}{transaction.note && <small>{transaction.note}</small>}</td><td>{transactionLabel(transaction.kind)}</td><td><strong className={delta > 0 ? 'text-green' : delta < 0 ? 'text-amber' : ''} dir="ltr">{delta > 0 ? '+' : delta < 0 ? '−' : ''}{formatStatementMoney(amount, transaction.currency ?? currency, numberFormat)}</strong></td><td dir="ltr">{formatStatementMoney(balance, currency, numberFormat)}</td></tr>)}</tbody></table>
    <footer className="print-footer account-print-footer"><span>كشف كامل لجميع الحركات المسجلة في الحساب · {currency}</span><span>{formatDate(new Date().toISOString(), { year: 'numeric', month: 'long', day: 'numeric' }, data.settings.dateFormat)}</span></footer>
  </article>
}

function formatStatementMoney(value: number, currency: string, numberFormat: 'arabic' | 'latin') {
  const locale = numberFormat === 'latin' ? 'ar-YE-u-nu-latn' : 'ar-YE'
  const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Math.abs(value))
  return `${currency} ${value < 0 ? '−' : ''}${amount}`
}

function emptyTransfer(data: VaultData): TransferFormState {
  const from = data.accounts.find((account) => !account.archived)
  const to = data.accounts.find((account) => !account.archived && account.id !== from?.id)
  return {
    fromAccountId: from?.id ?? '', toAccountId: to?.id ?? '',
    fromCurrency: from?.currency ?? data.settings.defaultCurrency, toCurrency: to?.currency ?? data.settings.defaultCurrency,
    amount: '', exchangeRate: '', fee: '0', date: localToday(), time: localTime(), description: '',
  }
}

function localTime() {
  const date = new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function transactionLabel(kind: Transaction['kind']) {
  const labels: Record<Transaction['kind'], string> = {
    income: 'إيراد', expense: 'مصروف', 'remittance-in': 'حوالة واردة', 'remittance-out': 'حوالة صادرة',
    'transfer-in': 'تحويل مستلم', 'transfer-out': 'تحويل مرسل', 'debt-out': 'دين مستحق لي', 'debt-in': 'دين مستحق عليّ',
    'repayment-in': 'تسديد وارد', 'repayment-out': 'تسديد صادر', deposit: 'إيداع', withdrawal: 'سحب', note: 'ملاحظة مالية',
    other: 'عملية أخرى', fee: 'رسوم', correction: 'قيد تصحيحي',
  }
  return labels[kind]
}

function runningBalanceFor(data: VaultData, account: FinancialAccount, target: Transaction, currency = target.currency ?? account.currency) {
  const entries = data.transactions.filter((transaction) => transaction.status !== 'reversed' && (transaction.accountId ?? data.accounts[0]?.id) === account.id && transactionCurrency(data, transaction) === currency)
    .sort((a, b) => `${a.date}${a.time ?? ''}${a.createdAt}`.localeCompare(`${b.date}${b.time ?? ''}${b.createdAt}`))
  let balance = accountOpeningBalance(account, currency)
  for (const entry of entries) {
    balance = roundMoney(balance + transactionDelta(entry.kind, entry.amount, entry.direction))
    if (entry.id === target.id) return balance
  }
  return accountBalance(data, account, currency)
}
