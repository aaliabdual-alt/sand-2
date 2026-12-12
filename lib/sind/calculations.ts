import type {
  CashDirection, DateFormat, Debt, DebtDirection, FinancialAccount,
  NumberFormat, Person, Transaction, TransactionKind, VaultData,
} from './types'

export function remainingDebt(debt: Debt) {
  if (debt.reversed) return 0
  const paid = debt.payments
    .filter((payment) => !payment.reversed)
    .reduce((sum, payment) => sum + payment.amount, 0)
  return Math.max(0, Math.round((debt.originalAmount - paid) * 100) / 100)
}

export function debtStatus(debt: Debt, today = localIsoDate(new Date())) {
  if (debt.reversed) return 'reversed' as const
  const remaining = remainingDebt(debt)
  if (remaining <= 0) return 'paid' as const
  if (debt.dueDate && debt.dueDate < today) return 'overdue' as const
  return 'active' as const
}

export function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function transactionDelta(kind: TransactionKind, amount: number, direction?: CashDirection) {
  const value = Math.abs(amount)
  if (['income', 'remittance-in', 'transfer-in', 'debt-in', 'repayment-in', 'deposit'].includes(kind)) return value
  if (['expense', 'remittance-out', 'transfer-out', 'debt-out', 'repayment-out', 'withdrawal', 'fee'].includes(kind)) return -value
  if (kind === 'correction' || kind === 'other') return direction === 'in' ? value : direction === 'out' ? -value : 0
  return 0
}

export function transactionInputs(transaction: Transaction) {
  if (transaction.status === 'reversed' || transaction.kind === 'transfer-in' || transaction.kind === 'transfer-out') return false
  return transactionDelta(transaction.kind, transaction.amount, transaction.direction) > 0
}

export function transactionOutputs(transaction: Transaction) {
  if (transaction.status === 'reversed' || transaction.kind === 'transfer-in' || transaction.kind === 'transfer-out') return false
  return transactionDelta(transaction.kind, transaction.amount, transaction.direction) < 0
}

export function accountCurrency(data: VaultData, accountId?: string) {
  return data.accounts.find((account) => account.id === accountId)?.currency ?? data.settings.defaultCurrency ?? data.settings.currency
}

export function accountCurrencies(account: FinancialAccount) {
  return Array.from(new Set([account.currency, ...(account.currencies ?? [])].filter((currency): currency is string => typeof currency === 'string' && currency.trim().length > 0)))
}

export function accountOpeningBalance(account: FinancialAccount, currency = account.currency) {
  const storedBalance = account.openingBalances?.[currency]
  if (typeof storedBalance === 'number' && Number.isFinite(storedBalance)) return roundMoney(storedBalance)
  return currency === account.currency && Number.isFinite(account.openingBalance) ? roundMoney(account.openingBalance) : 0
}

export function transactionCurrency(data: VaultData, transaction: Transaction) {
  return transaction.currency ?? accountCurrency(data, transaction.accountId)
}

export function accountBalance(data: VaultData, account: FinancialAccount | string, currency?: string) {
  const selected = typeof account === 'string' ? data.accounts.find((item) => item.id === account) : account
  if (!selected) return 0
  const selectedCurrency = currency ?? selected.currency
  return roundMoney(accountOpeningBalance(selected, selectedCurrency) + data.transactions.reduce((sum, transaction) => {
    if (transaction.status === 'reversed') return sum
    const transactionAccountId = transaction.accountId ?? data.accounts[0]?.id
    return transactionAccountId === selected.id && transactionCurrency(data, transaction) === selectedCurrency
      ? sum + transactionDelta(transaction.kind, transaction.amount, transaction.direction)
      : sum
  }, 0))
}

export function balancesByCurrency(data: VaultData) {
  const balances = new Map<string, number>()
  data.accounts.filter((account) => !account.archived).forEach((account) => accountCurrencies(account).forEach((currency) => {
    balances.set(currency, roundMoney((balances.get(currency) ?? 0) + accountBalance(data, account, currency)))
  }))
  return [...balances.entries()].map(([currency, balance]) => ({ currency, balance }))
}

export function accountMovement(data: VaultData, accountId: string, from: string, to: string, currency = accountCurrency(data, accountId)) {
  const transactions = data.transactions.filter((transaction) => transaction.status !== 'reversed' && (transaction.accountId ?? data.accounts[0]?.id) === accountId && transaction.date >= from && transaction.date <= to && transactionCurrency(data, transaction) === currency)
  const input = roundMoney(transactions.reduce((sum, transaction) => {
    const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
    return sum + Math.max(0, delta)
  }, 0))
  const output = roundMoney(transactions.reduce((sum, transaction) => {
    const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
    return sum + Math.max(0, -delta)
  }, 0))
  return { input, output, net: roundMoney(input - output), transactions }
}

export function currentBalance(data: VaultData, currency = data.settings.defaultCurrency ?? data.settings.currency) {
  return roundMoney(data.accounts.filter((account) => !account.archived && accountCurrencies(account).includes(currency)).reduce((sum, account) => sum + accountBalance(data, account, currency), 0))
}

export function periodMovement(data: VaultData, from: string, to: string, options: { currency?: string; accountId?: string; includeTransfers?: boolean } = {}) {
  const currency = options.currency ?? data.settings.defaultCurrency ?? data.settings.currency
  const transactions = data.transactions.filter((transaction) => {
    if (transaction.status === 'reversed' || transaction.date < from || transaction.date > to) return false
    if (options.accountId && (transaction.accountId ?? data.accounts[0]?.id) !== options.accountId) return false
    return transactionCurrency(data, transaction) === currency
  })
  const input = roundMoney(transactions.reduce((sum, transaction) => sum + (options.includeTransfers && transaction.kind === 'transfer-in' ? transaction.amount : transactionInputs(transaction) ? transaction.amount : 0), 0))
  const output = roundMoney(transactions.reduce((sum, transaction) => sum + (options.includeTransfers && transaction.kind === 'transfer-out' ? transaction.amount : transactionOutputs(transaction) ? transaction.amount : 0), 0))
  return { input, output, net: roundMoney(input - output), transactions }
}

export function debtTotals(data: VaultData, currency = data.settings.defaultCurrency ?? data.settings.currency) {
  return data.debts.reduce(
    (totals, debt) => {
      if (debt.reversed) return totals
      if ((debt.currency ?? accountCurrency(data, debt.accountId)) !== currency) return totals
      const remaining = remainingDebt(debt)
      if (debt.direction === 'receivable') totals.receivable = roundMoney(totals.receivable + remaining)
      else totals.payable = roundMoney(totals.payable + remaining)
      return totals
    },
    { receivable: 0, payable: 0 },
  )
}

export function personBalance(data: VaultData, personId: string, currency?: string) {
  const person = data.people.find((item) => item.id === personId)
  const targetCurrency = currency ?? person?.currency ?? data.settings.defaultCurrency
  const hasOpeningDebt = data.debts.some((debt) => debt.personId === personId && debt.isOpeningBalance && (debt.currency ?? accountCurrency(data, debt.accountId)) === targetCurrency)
  const opening = !hasOpeningDebt && person?.currency === targetCurrency && person.openingBalance
    ? (person.openingDirection === 'receivable' ? person.openingBalance : -person.openingBalance)
    : 0
  const debts = data.debts
    .filter((debt) => debt.personId === personId && !debt.isOpeningBalance && (debt.currency ?? accountCurrency(data, debt.accountId)) === targetCurrency)
    .reduce((sum, debt) => sum + (debt.direction === 'receivable' ? remainingDebt(debt) : -remainingDebt(debt)), 0)
  const openingDebt = data.debts.filter((debt) => debt.personId === personId && debt.isOpeningBalance && (debt.currency ?? accountCurrency(data, debt.accountId)) === targetCurrency)
    .reduce((sum, debt) => sum + (debt.direction === 'receivable' ? remainingDebt(debt) : -remainingDebt(debt)), 0)
  return roundMoney(opening + debts + openingDebt)
}

export function normalizeArabicText(value: string) {
  return value
    .trim()
    .toLocaleLowerCase('ar')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
}

export type PersonMatchKind = 'exact' | 'prefix' | 'partial'

export interface PersonSuggestion {
  person: Person
  matchKind: PersonMatchKind
  score: number
}

export function rankPeopleSuggestions(people: Person[], query: string, options: { includeArchived?: boolean; limit?: number } = {}): PersonSuggestion[] {
  const activePeople = options.includeArchived ? people : people.filter((person) => !person.archived)
  const normalizedQuery = normalizeArabicText(query)
  if (!normalizedQuery) {
    return [...activePeople]
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
        const lastDiff = (b.lastUsedAt ?? b.createdAt).localeCompare(a.lastUsedAt ?? a.createdAt)
        return lastDiff !== 0 ? lastDiff : a.name.localeCompare(b.name, 'ar')
      })
      .slice(0, options.limit ?? 8)
      .map((person) => ({ person, matchKind: 'partial' as const, score: person.pinned ? 50 : 10 }))
  }

  const tokens = normalizedQuery.split(' ').filter(Boolean)
  const matches: PersonSuggestion[] = []

  for (const person of activePeople) {
    const normName = normalizeArabicText(person.name)
    const normPhone = person.phone.replace(/\s+/g, '').toLowerCase()
    const normCode = (person.code ?? '').trim().toLowerCase()
    const normCategory = normalizeArabicText(person.category ?? '')
    const queryPhone = query.replace(/\s+/g, '').toLowerCase()

    let matchKind: PersonMatchKind | null = null
    let score = 0

    if (normName === normalizedQuery || (queryPhone && normPhone === queryPhone) || (normCode && normCode === normalizedQuery)) {
      matchKind = 'exact'
      score = 100
    } else if (normName.startsWith(normalizedQuery) || (queryPhone && normPhone.startsWith(queryPhone))) {
      matchKind = 'prefix'
      score = 75
    } else if (
      normName.includes(normalizedQuery) ||
      (queryPhone && normPhone.includes(queryPhone)) ||
      (normCode && normCode.includes(normalizedQuery)) ||
      (normCategory && normCategory.includes(normalizedQuery)) ||
      tokens.every((token) => normName.includes(token))
    ) {
      matchKind = 'partial'
      score = 45
    }

    if (matchKind) {
      if (person.pinned) score += 8
      if (person.lastUsedAt) score += 3
      matches.push({ person, matchKind, score })
    }
  }

  return matches
    .sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name, 'ar'))
    .slice(0, options.limit ?? 10)
}

export function generateReferenceCode(prefix: string, existingCount: number) {
  const year = new Date().getFullYear()
  return `${prefix}-${year}-${String(existingCount + 1).padStart(4, '0')}`
}

export function localIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function getDateRange(period: 'day' | 'month' | 'year', date = new Date()) {
  const year = date.getFullYear()
  const month = date.getMonth()
  if (period === 'day') {
    const day = localIsoDate(date)
    return { from: day, to: day }
  }
  if (period === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` }
  const mm = String(month + 1).padStart(2, '0')
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, '0')}`,
  }
}

export function formatMoney(value: number, currency = 'YER', numberFormat: NumberFormat = 'latin') {
  const safeValue = Number.isFinite(value) ? value : 0
  const numeralLocale = numberFormat === 'latin' ? 'ar-YE-u-nu-latn' : 'ar-YE'
  if (currency === 'YER') {
    const formatted = new Intl.NumberFormat(numeralLocale, { maximumFractionDigits: 2 }).format(safeValue)
    return `${formatted} ر.ي.`
  }
  try {
    return new Intl.NumberFormat(numberFormat === 'latin' ? 'ar-SA-u-nu-latn' : 'ar-SA', { style: 'currency', currency, maximumFractionDigits: 2 }).format(safeValue)
  } catch {
    return `${new Intl.NumberFormat(numeralLocale, { maximumFractionDigits: 2 }).format(safeValue)} ${currency}`
  }
}

export function formatDate(value: string, options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }, dateFormat: DateFormat = 'latin') {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value)
  if (Number.isNaN(date.getTime())) return value
  if (dateFormat === 'iso' && value.length === 10) return value
  const locale = dateFormat === 'latin' ? 'ar-YE-u-nu-latn' : 'ar-YE'
  return new Intl.DateTimeFormat(locale, options).format(date)
}

export function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 بايت'
  if (bytes < 1024) return `${bytes} بايت`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميجابايت`
}

export function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function invoiceTotals(invoice: { lines: { quantity: number; unitPrice: number }[]; discount: number; taxRate: number }) {
  const subtotal = roundMoney(invoice.lines.reduce((sum, line) => sum + Math.max(0, line.quantity) * Math.max(0, line.unitPrice), 0))
  const discounted = roundMoney(Math.max(0, subtotal - Math.max(0, invoice.discount)))
  const tax = roundMoney(discounted * Math.max(0, invoice.taxRate) / 100)
  return { subtotal, tax, total: roundMoney(discounted + tax) }
}

export function directionLabel(direction: DebtDirection) {
  return direction === 'receivable' ? 'لي' : 'عليّ'
}

interface CurrencyWordMeta {
  singular: string
  singularAcc: string
  dual: string
  plural: string
  feminine?: boolean
  subSingular: string
  subSingularAcc: string
  subDual: string
  subPlural: string
  subFeminine?: boolean
}

const CURRENCY_WORD_META: Record<string, CurrencyWordMeta> = {
  YER: {
    singular: 'ريال يمني',
    singularAcc: 'ريالاً يمنياً',
    dual: 'ريالان يمنيان',
    plural: 'ريالات يمنية',
    subSingular: 'فلس',
    subSingularAcc: 'فلساً',
    subDual: 'فلسان',
    subPlural: 'فلوس',
  },
  SAR: {
    singular: 'ريال سعودي',
    singularAcc: 'ريالاً سعودياً',
    dual: 'ريالان سعوديان',
    plural: 'ريالات سعودية',
    subSingular: 'هللة',
    subSingularAcc: 'هللة',
    subDual: 'هللتان',
    subPlural: 'هللات',
    subFeminine: true,
  },
  USD: {
    singular: 'دولار أمريكي',
    singularAcc: 'دولاراً أمريكياً',
    dual: 'دولاران أمريكيان',
    plural: 'دولارات أمريكية',
    subSingular: 'سنت',
    subSingularAcc: 'سنتاً',
    subDual: 'سنتان',
    subPlural: 'سنتات',
  },
  AED: {
    singular: 'درهم إماراتي',
    singularAcc: 'درهماً إماراتياً',
    dual: 'درهمان إماراتيان',
    plural: 'دراهم إماراتية',
    subSingular: 'فلس',
    subSingularAcc: 'فلساً',
    subDual: 'فلسان',
    subPlural: 'فلوس',
  },
  EUR: {
    singular: 'يورو',
    singularAcc: 'يورو',
    dual: 'يوروان',
    plural: 'يورو',
    subSingular: 'سنت',
    subSingularAcc: 'سنتاً',
    subDual: 'سنتان',
    subPlural: 'سنتات',
  },
  KWD: {
    singular: 'دينار كويتي',
    singularAcc: 'ديناراً كويتياً',
    dual: 'ديناران كويتيان',
    plural: 'دنانير كويتية',
    subSingular: 'فلس',
    subSingularAcc: 'فلساً',
    subDual: 'فلسان',
    subPlural: 'فلوس',
  },
  BHD: {
    singular: 'دينار بحريني',
    singularAcc: 'ديناراً بحرينياً',
    dual: 'ديناران بحرينيان',
    plural: 'دنانير بحرينية',
    subSingular: 'فلس',
    subSingularAcc: 'فلساً',
    subDual: 'فلسان',
    subPlural: 'فلوس',
  },
  OMR: {
    singular: 'ريال عماني',
    singularAcc: 'ريالاً عمانياً',
    dual: 'ريالان عمانيان',
    plural: 'ريالات عمانية',
    subSingular: 'بيسة',
    subSingularAcc: 'بيسة',
    subDual: 'بيستان',
    subPlural: 'بيسات',
    subFeminine: true,
  },
  QAR: {
    singular: 'ريال قطري',
    singularAcc: 'ريالاً قطرياً',
    dual: 'ريالان قطريان',
    plural: 'ريالات قطرية',
    subSingular: 'درهم',
    subSingularAcc: 'درهماً',
    subDual: 'درهمان',
    subPlural: 'دراهم',
  },
  JOD: {
    singular: 'دينار أردني',
    singularAcc: 'ديناراً أردنياً',
    dual: 'ديناران أردنيان',
    plural: 'دنانير أردنية',
    subSingular: 'قرش',
    subSingularAcc: 'قرشاً',
    subDual: 'قرشان',
    subPlural: 'قروش',
  },
  EGP: {
    singular: 'جنيه مصري',
    singularAcc: 'جنيهاً مصرياً',
    dual: 'جنيهان مصريان',
    plural: 'جنيهات مصرية',
    subSingular: 'قرش',
    subSingularAcc: 'قرشاً',
    subDual: 'قرشان',
    subPlural: 'قروش',
  },
  IQD: {
    singular: 'دينار عراقي',
    singularAcc: 'ديناراً عراقياً',
    dual: 'ديناران عراقيان',
    plural: 'دنانير عراقية',
    subSingular: 'فلس',
    subSingularAcc: 'فلساً',
    subDual: 'فلسان',
    subPlural: 'فلوس',
  },
  GBP: {
    singular: 'جنيه إسترليني',
    singularAcc: 'جنيهاً إسترلينياً',
    dual: 'جنيهان إسترلينيان',
    plural: 'جنيهات إسترلينية',
    subSingular: 'بنس',
    subSingularAcc: 'بنساً',
    subDual: 'بنسان',
    subPlural: 'بنسات',
  },
  CAD: {
    singular: 'دولار كندي',
    singularAcc: 'دولاراً كندياً',
    dual: 'دولاران كنديان',
    plural: 'دولارات كندية',
    subSingular: 'سنت',
    subSingularAcc: 'سنتاً',
    subDual: 'سنتان',
    subPlural: 'سنتات',
  },
  AUD: {
    singular: 'دولار أسترالي',
    singularAcc: 'دولاراً أسترالياً',
    dual: 'دولاران أستراليان',
    plural: 'دولارات أسترالية',
    subSingular: 'سنت',
    subSingularAcc: 'سنتاً',
    subDual: 'سنتان',
    subPlural: 'سنتات',
  },
  TRY: {
    singular: 'ليرة تركية',
    singularAcc: 'ليرة تركية',
    dual: 'ليرتان تركيتان',
    plural: 'ليرات تركية',
    feminine: true,
    subSingular: 'قرش',
    subSingularAcc: 'قرشاً',
    subDual: 'قرشان',
    subPlural: 'قروش',
  },
  INR: {
    singular: 'روبية هندية',
    singularAcc: 'روبية هندية',
    dual: 'روبيتان هنديتان',
    plural: 'روبيات هندية',
    feminine: true,
    subSingular: 'بيسة',
    subSingularAcc: 'بيسة',
    subDual: 'بيستان',
    subPlural: 'بيسات',
    subFeminine: true,
  },
  CNY: {
    singular: 'يوان صيني',
    singularAcc: 'يواناً صينياً',
    dual: 'يوانان صينيان',
    plural: 'يوانات صينية',
    subSingular: 'فن',
    subSingularAcc: 'فناً',
    subDual: 'فنان',
    subPlural: 'فنات',
  },
  JPY: {
    singular: 'ين ياباني',
    singularAcc: 'يناً يابانياً',
    dual: 'ينان يابانيان',
    plural: 'ينات يابانية',
    subSingular: 'سن',
    subSingularAcc: 'سناً',
    subDual: 'سنان',
    subPlural: 'سنات',
  },
  CHF: {
    singular: 'فرنك سويسري',
    singularAcc: 'فرنكاً سويسرياً',
    dual: 'فرنكان سويسريان',
    plural: 'فرنكات سويسرية',
    subSingular: 'رابن',
    subSingularAcc: 'رابناً',
    subDual: 'رابنان',
    subPlural: 'رابنات',
  },
}

const ARABIC_ONES_MASC = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة']
const ARABIC_ONES_FEM = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع']
const ARABIC_TEENS_MASC = [
  'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر',
  'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر',
]
const ARABIC_TEENS_FEM = [
  'عشر', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة',
  'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة',
]
const ARABIC_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const ARABIC_HUNDREDS = [
  '', 'مائة', 'مائتان', 'ثلاث مائة', 'أربع مائة', 'خمس مائة',
  'ست مائة', 'سبع مائة', 'ثماني مائة', 'تسع مائة',
]

function convertArabicGroup(n: number, feminine: boolean): string {
  if (n <= 0 || n >= 1000) return ''
  const h = Math.floor(n / 100)
  const rem = n % 100
  const parts: string[] = []
  if (h > 0) {
    parts.push(h === 2 && rem === 0 ? 'مائتان' : ARABIC_HUNDREDS[h])
  }
  if (rem > 0) {
    const ones = feminine ? ARABIC_ONES_FEM : ARABIC_ONES_MASC
    const teens = feminine ? ARABIC_TEENS_FEM : ARABIC_TEENS_MASC
    if (rem === 10) {
      parts.push(teens[0])
    } else if (rem < 10) {
      parts.push(ones[rem])
    } else if (rem < 20) {
      parts.push(teens[rem - 10])
    } else {
      const unit = rem % 10
      const ten = Math.floor(rem / 10)
      if (unit === 0) {
        parts.push(ARABIC_TENS[ten])
      } else {
        const unitWord = unit === 1 && feminine ? 'إحدى' : ones[unit]
        parts.push(`${unitWord} و${ARABIC_TENS[ten]}`)
      }
    }
  }
  return parts.join(' و')
}

function formatArabicIntegerWithUnit(
  value: number,
  unit: {
    singular: string
    singularAcc: string
    dual: string
    plural: string
    feminine?: boolean
  },
): string {
  if (value === 0) return `صفر ${unit.singular}`
  if (value === 1) return `${unit.singular} ${unit.feminine ? 'واحدة' : 'واحد'}`
  if (value === 2) return unit.dual

  const lastTwo = value % 100
  if (value < 1000) {
    const h = Math.floor(value / 100)
    if (h > 0 && lastTwo === 0) {
      const hundredPhrase = h === 2 ? 'مائتا' : ARABIC_HUNDREDS[h]
      return `${hundredPhrase} ${unit.singular}`
    }
    if (value >= 3 && value <= 10) {
      return `${convertArabicGroup(value, Boolean(unit.feminine))} ${unit.plural}`
    }
    const words = convertArabicGroup(value, Boolean(unit.feminine))
    return `${words} ${unit.singularAcc}`
  }

  const scales = [
    { divisor: 1_000_000_000, singular: 'مليار', dual: 'ملياران', dualExact: 'مليارا', plural: 'مليارات', acc: 'ملياراً' },
    { divisor: 1_000_000, singular: 'مليون', dual: 'مليونان', dualExact: 'مليونا', plural: 'ملايين', acc: 'مليوناً' },
    { divisor: 1_000, singular: 'ألف', dual: 'ألفان', dualExact: 'ألفا', plural: 'آلاف', acc: 'ألفاً' },
  ]

  let remaining = value
  const segments: string[] = []
  let hasFollowingUnits = false

  for (const scale of scales) {
    const group = Math.floor(remaining / scale.divisor)
    if (group <= 0) continue
    remaining %= scale.divisor
    const isExactEnd = remaining === 0
    if (group === 1) {
      segments.push(scale.singular)
    } else if (group === 2) {
      segments.push(isExactEnd ? scale.dualExact : scale.dual)
    } else if (group >= 3 && group <= 10) {
      segments.push(`${convertArabicGroup(group, false)} ${scale.plural}`)
    } else {
      const remGroup = group % 100
      if (!isExactEnd && remGroup >= 11) {
        segments.push(`${convertArabicGroup(group, false)} ${scale.acc}`)
      } else {
        segments.push(`${convertArabicGroup(group, false)} ${scale.singular}`)
      }
    }
  }

  if (remaining > 0) {
    hasFollowingUnits = true
    segments.push(convertArabicGroup(remaining, Boolean(unit.feminine)))
  }

  const phrase = segments.join(' و')
  if (!hasFollowingUnits) {
    return `${phrase} ${unit.singular}`
  }
  const tailTwo = remaining % 100
  if (tailTwo === 0) {
    return `${phrase} ${unit.singular}`
  }
  if (tailTwo >= 3 && tailTwo <= 10 && remaining < 11) {
    return `${phrase} ${unit.plural}`
  }
  if (remaining === 1) {
    return `${phrase} ${unit.singular}`
  }
  if (remaining === 2) {
    return `${phrase} ${unit.dual}`
  }
  return `${phrase} ${unit.singularAcc}`
}

export function amountToArabicWords(amount: number | string, currencyCode = 'YER'): string {
  const normalized =
    typeof amount === 'string'
      ? amount
          .trim()
          .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
          .replace(/[٫,]/g, '.')
      : String(amount)

  if (!normalized) return ''
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) return ''

  const negative = parsed < 0
  const absValue = Math.min(Math.abs(parsed), 999_999_999_999.99)
  let intPart = Math.floor(absValue)
  let subPart = Math.round((absValue - intPart) * 100)
  if (subPart >= 100) {
    intPart += 1
    subPart -= 100
  }

  const code = (currencyCode || 'YER').trim().toUpperCase()
  const meta: CurrencyWordMeta = CURRENCY_WORD_META[code] ?? {
    singular: code,
    singularAcc: code,
    dual: code,
    plural: code,
    subSingular: 'جزء',
    subSingularAcc: 'جزءاً',
    subDual: 'جزءان',
    subPlural: 'أجزاء',
  }

  const mainWords = formatArabicIntegerWithUnit(intPart, meta)
  if (subPart === 0) {
    return negative && intPart > 0 ? `سالب ${mainWords}` : mainWords
  }

  const subWords = formatArabicIntegerWithUnit(subPart, {
    singular: meta.subSingular,
    singularAcc: meta.subSingularAcc,
    dual: meta.subDual,
    plural: meta.subPlural,
    feminine: meta.subFeminine,
  })

  const combined = intPart === 0 ? subWords : `${mainWords} و${subWords}`
  return negative ? `سالب ${combined}` : combined
}
