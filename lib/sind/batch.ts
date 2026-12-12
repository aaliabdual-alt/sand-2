import {
  accountCurrencies,
  generateReferenceCode,
  newId,
  normalizeArabicText,
  roundMoney,
  transactionCurrency,
  transactionDelta,
} from './calculations'
import type {
  Debt,
  Invoice,
  InvoiceAccent,
  InvoiceDocumentType,
  InvoiceLine,
  Person,
  Transaction,
  TransactionKind,
  VaultData,
} from './types'

export type BatchRowKind =
  | 'expense'
  | 'income'
  | 'debt-receivable'
  | 'debt-payable'
  | 'remittance-in'
  | 'remittance-out'
  | 'deposit'
  | 'withdrawal'

export interface BatchEntryInput {
  entryType: BatchRowKind
  accountId: string
  currency: string
  amount: number
  date: string
  time: string
  dueDate?: string
  category: string
  description: string
  note?: string
  method: 'cash' | 'transfer' | 'credit'
  personId?: string
  personName?: string
}

export interface BatchCommitSummary {
  savedCount: number
  createdTransactions: number
  createdDebts: number
  createdPeople: number
}

export const BATCH_ROW_KIND_LABELS: Record<BatchRowKind, string> = {
  expense: 'مصروف',
  income: 'إيراد / دخل',
  'debt-receivable': 'دين مستحق لي',
  'debt-payable': 'دين مستحق عليّ',
  'remittance-in': 'حوالة واردة',
  'remittance-out': 'حوالة صادرة',
  deposit: 'إيداع',
  withdrawal: 'سحب',
}

export type DateRangeOperationCategory = 'all' | 'income' | 'expense' | 'debt' | 'remittance' | 'other'

export interface DateRangeOperation {
  id: string
  date: string
  time: string
  kind: TransactionKind
  kindLabel: string
  categoryGroup: Exclude<DateRangeOperationCategory, 'all'>
  accountId: string
  accountName: string
  currency: string
  amount: number
  signedDelta: number
  personId?: string
  personName?: string
  description: string
  note: string
  reference?: string
  debtId?: string
  invoiceId?: string
  method: Transaction['method']
}

const TX_KIND_LABELS: Record<TransactionKind, string> = {
  income: 'إيراد',
  expense: 'مصروف',
  'remittance-in': 'حوالة واردة',
  'remittance-out': 'حوالة صادرة',
  'transfer-in': 'تحويل مستلم',
  'transfer-out': 'تحويل مرسل',
  'debt-out': 'دين مستحق لي',
  'debt-in': 'دين مستحق عليّ',
  'repayment-in': 'تسديد وارد',
  'repayment-out': 'تسديد صادر',
  deposit: 'إيداع',
  withdrawal: 'سحب',
  note: 'ملاحظة مالية',
  other: 'عملية أخرى',
  fee: 'رسوم',
  correction: 'قيد تصحيحي',
}

function resolveOrCreatePerson(
  draft: VaultData,
  personId: string | undefined,
  personName: string | undefined,
  currency: string,
  nowIso: string,
): { person?: Person; created: boolean } {
  const typedName = personName?.trim() ?? ''
  const normalizedName = typedName ? normalizeArabicText(typedName) : ''
  let person = personId ? draft.people.find((item) => item.id === personId) : undefined
  if (!person && !personId && normalizedName) {
    person = draft.people.find((item) => normalizeArabicText(item.name) === normalizedName)
  }
  if (typedName && !person) {
    person = {
      id: newId(),
      name: typedName,
      phone: '',
      address: '',
      notes: '',
      openingBalance: 0,
      openingDirection: 'receivable',
      currency,
      code: `P-${String(draft.people.length + 1).padStart(3, '0')}`,
      lastUsedAt: nowIso,
      createdAt: nowIso,
    }
    draft.people.push(person)
    return { person, created: true }
  }
  if (person) {
    person.lastUsedAt = nowIso
  }
  return { person, created: false }
}

/**
 * Atomically applies a batch of mixed financial operations (expenses, incomes,
 * remittances, deposits/withdrawals, and debts) into the vault draft.
 */
export function applyBatchEntries(draft: VaultData, entries: BatchEntryInput[]): BatchCommitSummary {
  if (!entries.length) {
    throw new Error('أضف صفاً واحداً على الأقل قبل الحفظ.')
  }

  const nowIso = new Date().toISOString()
  let createdTransactions = 0
  let createdDebts = 0
  let createdPeople = 0

  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx]
    const rowNum = idx + 1
    const account = draft.accounts.find((item) => item.id === entry.accountId && !item.archived)
    if (!account) {
      throw new Error(`الصف رقم ${rowNum}: اختر حساباً نشطاً وصالحاً.`)
    }
    const currency = entry.currency || account.currency
    if (!accountCurrencies(account).includes(currency)) {
      throw new Error(`الصف رقم ${rowNum}: العملة ${currency} غير مفعلة في حساب ${account.name}.`)
    }
    const amount = roundMoney(Number(entry.amount))
    if (!Number.isFinite(amount) || amount <= 0 || amount > 9_000_000_000_000) {
      throw new Error(`الصف رقم ${rowNum}: أدخل مبلغاً موجباً وصحيحاً.`)
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
      throw new Error(`الصف رقم ${rowNum}: أدخل تاريخاً صحيحاً.`)
    }
    const cleanTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time) ? entry.time : '12:00'

    const isDebt = entry.entryType === 'debt-receivable' || entry.entryType === 'debt-payable'
    const typedPerson = entry.personName?.trim() ?? ''
    if (isDebt && !typedPerson && !entry.personId) {
      throw new Error(`الصف رقم ${rowNum}: أدخل اسم الشخص للعملية المسجلة كدين.`)
    }

    const { person, created } = resolveOrCreatePerson(draft, entry.personId, entry.personName, currency, nowIso)
    if (created) createdPeople += 1
    const resolvedName = person?.name ?? (typedPerson || undefined)

    if (isDebt) {
      const direction: Debt['direction'] = entry.entryType === 'debt-receivable' ? 'receivable' : 'payable'
      const debtId = newId()
      const txId = newId()
      const cleanNote = (entry.note?.trim() || entry.description.trim()).slice(0, 500)
      const debt: Debt = {
        id: debtId,
        personId: person?.id,
        accountId: account.id,
        currency,
        personName: resolvedName ?? 'طرف غير مسمى',
        direction,
        originalAmount: amount,
        date: entry.date,
        time: cleanTime,
        dueDate: entry.dueDate?.trim() ?? '',
        note: cleanNote,
        attachments: [],
        payments: [],
        history: [
          {
            id: newId(),
            action: 'إنشاء الدين (تسجيل متعدد)',
            date: nowIso,
            detail: `المبلغ الأصلي ${amount} ${currency}`,
          },
        ],
        isOpeningBalance: false,
        archived: false,
        reversed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      const transaction: Transaction = {
        id: txId,
        reference: generateReferenceCode('DB', draft.transactions.length),
        kind: direction === 'receivable' ? 'debt-out' : 'debt-in',
        amount,
        date: entry.date,
        time: cleanTime,
        accountId: account.id,
        currency,
        status: 'active',
        category: entry.category.trim() || (direction === 'receivable' ? 'إقراض' : 'اقتراض'),
        description:
          entry.description.trim() ||
          (direction === 'receivable' ? `إقراض ${debt.personName}` : `اقتراض من ${debt.personName}`),
        note: cleanNote,
        method: entry.method || 'cash',
        personId: person?.id,
        personName: debt.personName,
        debtId,
        attachments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      draft.debts.push(debt)
      draft.transactions.push(transaction)
      createdDebts += 1
      createdTransactions += 1
    } else {
      const txKind = entry.entryType as TransactionKind
      const defaultCategory =
        txKind === 'income'
          ? 'إيراد عام'
          : txKind === 'expense'
          ? 'مصروف عام'
          : BATCH_ROW_KIND_LABELS[entry.entryType]
      const transaction: Transaction = {
        id: newId(),
        reference: generateReferenceCode('TX', draft.transactions.length),
        kind: txKind,
        amount,
        date: entry.date,
        time: cleanTime,
        accountId: account.id,
        currency,
        status: 'active',
        category: entry.category.trim() || defaultCategory,
        description: entry.description.trim() || entry.category.trim() || BATCH_ROW_KIND_LABELS[entry.entryType],
        note: entry.note?.trim() ?? '',
        method: entry.method || 'cash',
        personId: person?.id,
        personName: resolvedName,
        attachments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      draft.transactions.push(transaction)
      createdTransactions += 1
    }
  }

  return {
    savedCount: entries.length,
    createdTransactions,
    createdDebts,
    createdPeople,
  }
}

export function classifyOperationCategory(kind: TransactionKind): Exclude<DateRangeOperationCategory, 'all'> {
  if (kind === 'income' || kind === 'deposit') return 'income'
  if (kind === 'expense' || kind === 'withdrawal' || kind === 'fee') return 'expense'
  if (kind === 'debt-in' || kind === 'debt-out' || kind === 'repayment-in' || kind === 'repayment-out') return 'debt'
  if (kind === 'remittance-in' || kind === 'remittance-out') return 'remittance'
  return 'other'
}

export function collectOperationsInDateRange(
  data: VaultData,
  options: {
    dateFrom?: string
    dateTo?: string
    accountId?: string
    currency?: string
    personId?: string
    personQuery?: string
    category?: DateRangeOperationCategory
    includeTransfers?: boolean
  },
): DateRangeOperation[] {
  const reversedIds = new Set(data.transactions.flatMap((tx) => (tx.reversalOf ? [tx.reversalOf] : [])))
  const accountMap = new Map(data.accounts.map((acc) => [acc.id, acc.name]))
  const personTerm = options.personQuery ? normalizeArabicText(options.personQuery) : ''

  return data.transactions
    .filter((tx) => {
      if (tx.status === 'reversed' || tx.reversalOf || reversedIds.has(tx.id)) return false
      if (!options.includeTransfers && (tx.kind === 'transfer-in' || tx.kind === 'transfer-out')) return false
      if (options.dateFrom && tx.date < options.dateFrom) return false
      if (options.dateTo && tx.date > options.dateTo) return false
      const txAcc = tx.accountId ?? data.accounts[0]?.id ?? ''
      if (options.accountId && txAcc !== options.accountId) return false
      const curr = transactionCurrency(data, tx)
      if (options.currency && curr !== options.currency) return false
      if (options.personId && tx.personId !== options.personId) return false
      if (personTerm && !options.personId) {
        const hay = normalizeArabicText(`${tx.personName ?? ''} ${tx.description} ${tx.category} ${tx.note ?? ''}`)
        if (!hay.includes(personTerm)) return false
      }
      const catGroup = classifyOperationCategory(tx.kind)
      if (options.category && options.category !== 'all' && catGroup !== options.category) return false
      return true
    })
    .sort((a, b) => `${a.date}T${a.time ?? '00:00'}${a.createdAt}`.localeCompare(`${b.date}T${b.time ?? '00:00'}${b.createdAt}`))
    .map((tx) => {
      const txAcc = tx.accountId ?? data.accounts[0]?.id ?? ''
      const curr = transactionCurrency(data, tx)
      return {
        id: tx.id,
        date: tx.date,
        time: tx.time ?? '12:00',
        kind: tx.kind,
        kindLabel: TX_KIND_LABELS[tx.kind] ?? tx.kind,
        categoryGroup: classifyOperationCategory(tx.kind),
        accountId: txAcc,
        accountName: accountMap.get(txAcc) ?? 'الحساب الرئيسي',
        currency: curr,
        amount: roundMoney(tx.amount),
        signedDelta: transactionDelta(tx.kind, tx.amount, tx.direction),
        personId: tx.personId,
        personName: tx.personName,
        description: tx.description || tx.category || TX_KIND_LABELS[tx.kind] || 'عملية مالية',
        note: tx.note ?? '',
        reference: tx.reference,
        debtId: tx.debtId,
        invoiceId: tx.invoiceId,
        method: tx.method,
      }
    })
}

export function buildDateRangeInvoice(
  data: VaultData,
  params: {
    operations: DateRangeOperation[]
    dateFrom: string
    dateTo: string
    documentType: InvoiceDocumentType
    customer: string
    customerPersonId?: string
    accountId: string
    currency: string
    accent: InvoiceAccent
    notes?: string
    signature?: string
    status?: Invoice['status']
  },
): Invoice {
  const nowIso = new Date().toISOString()
  const nowDate = new Date()
  const timeStr = `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`
  const prefix = data.settings.invoicePrefix || 'SND'
  const typeTag =
    params.documentType === 'purchase'
      ? 'PUR'
      : params.documentType === 'receipt'
      ? 'RCP'
      : params.documentType === 'payment'
      ? 'PAY'
      : prefix
  const year = new Date(`${params.dateTo || nowIso.slice(0, 10)}T12:00:00`).getFullYear()

  const lines: InvoiceLine[] = params.operations.map((op) => {
    const parts = [`[${op.date}]`, op.kindLabel, op.description]
    if (op.personName && !op.description.includes(op.personName)) {
      parts.push(`(${op.personName})`)
    }
    return {
      id: newId(),
      description: parts.join(' — '),
      quantity: 1,
      unitPrice: roundMoney(op.amount),
    }
  })

  const rangeSummaryNote = `فاتورة وكشف عمليات للفترة من ${params.dateFrom || 'البداية'} إلى ${params.dateTo || 'الآن'} (${params.operations.length} عمليات).`
  const combinedNotes = [rangeSummaryNote, params.notes?.trim()].filter(Boolean).join('\n')

  return {
    id: newId(),
    number: `${typeTag}-${year}-${String(data.settings.nextInvoiceNumber).padStart(4, '0')}`,
    documentType: params.documentType,
    customer: params.customer.trim() || `ملخص الفترة (${params.dateFrom} ← ${params.dateTo})`,
    customerPersonId: params.customerPersonId || undefined,
    accountId: params.accountId,
    currency: params.currency,
    accent: params.accent,
    date: params.dateTo || nowIso.slice(0, 10),
    time: timeStr,
    lines,
    discount: 0,
    taxRate: 0,
    notes: combinedNotes,
    signature: params.signature?.trim() ?? '',
    attachments: [],
    status: params.status ?? 'issued',
    history: [
      {
        id: newId(),
        date: nowIso,
        summary: `تم تجميع وتصدير ${params.operations.length} عملية بين ${params.dateFrom || 'البداية'} و ${params.dateTo || 'الآن'}.`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}

export function applyDebtUpdate(draft: VaultData, debt: Debt): void {
  const index = draft.debts.findIndex((item) => item.id === debt.id)
  if (index < 0) throw new Error('لم يتم العثور على الدين.')
  const original = draft.debts[index]
  const lockedFinancials = original.payments.length > 0 || Boolean(original.reversed)

  if (
    lockedFinancials &&
    (debt.originalAmount !== original.originalAmount ||
      debt.direction !== original.direction ||
      debt.accountId !== original.accountId ||
      debt.currency !== original.currency)
  ) {
    throw new Error('لا يمكن تغيير أصل الدين أو اتجاهه أو حسابه بعد تسجيل تسديدات عليه.')
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(debt.date)) {
    throw new Error('تاريخ الدين غير صالح.')
  }

  if (!lockedFinancials) {
    const account = draft.accounts.find((item) => item.id === debt.accountId && !item.archived)
    const curr = debt.currency ?? account?.currency
    if (!account || !curr || !accountCurrencies(account).includes(curr)) {
      throw new Error('اختر حساباً نشطاً يدعم عملة الدين.')
    }
    if (!Number.isFinite(debt.originalAmount) || debt.originalAmount <= 0) {
      throw new Error('مبلغ الدين الأصلي غير صالح.')
    }
  }

  const nowIso = new Date().toISOString()
  draft.debts[index] = {
    ...debt,
    originalAmount: roundMoney(debt.originalAmount),
    updatedAt: nowIso,
  }

  const paymentTxIds = new Set(original.payments.map((p) => p.transactionId))
  draft.transactions.forEach((transaction) => {
    if (transaction.debtId !== debt.id) return
    transaction.personId = debt.personId
    transaction.personName = debt.personName
    transaction.updatedAt = nowIso

    const isInitialDebtTx = !paymentTxIds.has(transaction.id) && !transaction.reversalOf
    if (isInitialDebtTx) {
      transaction.date = debt.date
      transaction.time = debt.time ?? transaction.time
      transaction.note = debt.note
      if (!lockedFinancials) {
        transaction.amount = roundMoney(debt.originalAmount)
        transaction.kind = debt.direction === 'receivable' ? 'debt-out' : 'debt-in'
        transaction.accountId = debt.accountId
        transaction.currency = debt.currency
        transaction.category = debt.direction === 'receivable' ? 'إقراض' : 'اقتراض'
        transaction.description =
          debt.direction === 'receivable' ? `إقراض ${debt.personName}` : `اقتراض من ${debt.personName}`
      }
    }
  })
}

export function applyDebtDeletion(draft: VaultData, debtId: string): Debt {
  const debt = draft.debts.find((item) => item.id === debtId)
  if (!debt) throw new Error('لم يتم العثور على الدين.')
  if (debt.reversed || debt.payments.some((p) => !p.reversed)) {
    throw new Error('لا يمكن حذف دين عليه تسديدات نشطة أو معكوسة. اعكس التسديدات أولاً أو استخدم الأرشفة.')
  }
  draft.debts = draft.debts.filter((item) => item.id !== debtId)
  draft.transactions = draft.transactions.filter((tx) => tx.debtId !== debtId)
  return debt
}

