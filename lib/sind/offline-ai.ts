import {
  accountBalance, accountCurrencies, accountCurrency, balancesByCurrency,
  debtStatus, debtTotals, formatDate, formatMoney, getDateRange, invoiceTotals,
  localIsoDate, normalizeArabicText, periodMovement, personBalance, remainingDebt,
  roundMoney, transactionCurrency, transactionDelta, transactionInputs, transactionOutputs,
} from './calculations'
import { runIntegrityAudit, type IntegrityReport } from './integrity'
import { searchVault, type SearchResultItem } from './search'
import type { Debt, FinancialAccount, Invoice, Person, Transaction, VaultData } from './types'

export interface ParsedDateRange {
  from?: string
  to?: string
  label?: string
}

export interface PersonStatementPeriodSummary {
  currency: string
  inflow: number
  outflow: number
  netMovement: number
  debtsAddedReceivable: number
  debtsAddedPayable: number
  paymentsReceived: number
  paymentsMade: number
  currentNetBalance: number
}

export interface OfflineAiPersonReport {
  person: Person
  dateFrom?: string
  dateTo?: string
  rangeLabel: string
  transactions: Transaction[]
  debts: Debt[]
  invoices: Invoice[]
  summaries: PersonStatementPeriodSummary[]
  shareText: string
}

export type OfflineAiResponseKind =
  | 'person_statement'
  | 'person_not_found'
  | 'balances'
  | 'overdue_debts'
  | 'period_summary'
  | 'unpaid_invoices'
  | 'integrity_audit'
  | 'search_results'
  | 'help'

export interface OfflineAiResponse {
  id: string
  query: string
  kind: OfflineAiResponseKind
  title: string
  summary: string
  dateRange?: ParsedDateRange
  personReport?: OfflineAiPersonReport
  alternativePeople?: Person[]
  accountsBreakdown?: { account: FinancialAccount; balances: { currency: string; balance: number }[] }[]
  currencyTotals?: { currency: string; balance: number }[]
  overdueDebts?: Debt[]
  periodStats?: {
    currency: string
    input: number
    output: number
    net: number
    count: number
    topCategories: { category: string; amount: number }[]
  }
  unpaidInvoices?: Invoice[]
  integrityReport?: IntegrityReport
  searchResults?: SearchResultItem[]
  suggestions?: string[]
  createdAt: string
}

export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
}

const ARABIC_MONTHS: Record<string, number> = {
  'يناير': 1, 'كانون الثاني': 1,
  'فبراير': 2, 'شباط': 2,
  'مارس': 3, 'اذار': 3, 'آذار': 3,
  'ابريل': 4, 'أبريل': 4, 'نيسان': 4,
  'مايو': 5, 'ايار': 5, 'أيار': 5,
  'يونيو': 6, 'حزيران': 6,
  'يوليو': 7, 'تموز': 7,
  'اغسطس': 8, 'أغسطس': 8, 'اب': 8, 'آب': 8,
  'سبتمبر': 9, 'ايلول': 9, 'أيلول': 9,
  'اكتوبر': 10, 'أكتوبر': 10, 'تشرين الاول': 10, 'تشرين الأول': 10,
  'نوفمبر': 11, 'تشرين الثاني': 11,
  'ديسمبر': 12, 'كانون الاول': 12, 'كانون الأول': 12,
}

function toIso(year: number, month: number, day: number): string | undefined {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return undefined
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return undefined
  const dt = new Date(year, month - 1, day)
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return undefined
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseSingleDateToken(raw: string, referenceNow: Date): { iso?: string; isRange?: ParsedDateRange } {
  const clean = normalizeArabicText(normalizeDigits(raw))
  if (!clean) return {}

  if (/^(اليوم|الان|الآن|هذا اليوم)$/.test(clean)) {
    return { iso: localIsoDate(referenceNow) }
  }
  if (/^(امس|البارحه|أمس)$/.test(clean)) {
    const yesterday = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 1)
    return { iso: localIsoDate(yesterday) }
  }
  if (/^(بدايه الشهر|اول الشهر|بدايه هذا الشهر)$/.test(clean)) {
    return { iso: getDateRange('month', referenceNow).from }
  }
  if (/^(نهايه الشهر|اخر الشهر)$/.test(clean)) {
    return { iso: getDateRange('month', referenceNow).to }
  }
  if (/^(بدايه السنه|اول السنه|بدايه العام)$/.test(clean)) {
    return { iso: getDateRange('year', referenceNow).from }
  }
  if (/^(بدايه الاسبوع|اول الاسبوع)$/.test(clean)) {
    const d = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 6)
    return { iso: localIsoDate(d) }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  let m = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (m) return { iso: toIso(Number(m[1]), Number(m[2]), Number(m[3])) }

  // DD/MM/YYYY or DD-MM-YYYY
  m = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (m) return { iso: toIso(Number(m[3]), Number(m[2]), Number(m[1])) }

  // DD <arabic month> YYYY
  for (const [monthName, monthNum] of Object.entries(ARABIC_MONTHS)) {
    const normMonth = normalizeArabicText(monthName)
    const pattern = new RegExp(`^(\\d{1,2})\\s+${normMonth}(?:\\s+(\\d{4}))?$`)
    const mm = clean.match(pattern)
    if (mm) {
      const year = mm[2] ? Number(mm[2]) : referenceNow.getFullYear()
      return { iso: toIso(year, monthNum, Number(mm[1])) }
    }
  }

  return {}
}

export function parseArabicDateRange(query: string, referenceNow = new Date()): ParsedDateRange & { strippedQuery: string } {
  const normalized = normalizeDigits(query)
  const normAr = normalizeArabicText(normalized)
  const todayIso = localIsoDate(referenceNow)

  // Pattern 1: Explicit numeric range: من (تاريخ)? D1 (إلى|الى|حتى|-) (تاريخ)? D2
  const explicitPattern = /(?:من\s*(?:تاريخ)?)\s*([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4}|[0-9]{1,2}\s+[أ-ي]+(?:\s+[0-9]{4})?|بداية\s+الشهر|أول\s+الشهر|بداية\s+السنة|بداية\s+الأسبوع|أمس|البارحة|اليوم)\s+(?:إلى|الى|حتى|لغاية|-)\s*(?:تاريخ)?\s*([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4}|[0-9]{1,2}\s+[أ-ي]+(?:\s+[0-9]{4})?|نهاية\s+الشهر|آخر\s+الشهر|أمس|البارحة|اليوم)/i
  const explicitMatch = normalized.match(explicitPattern)
  if (explicitMatch) {
    const start = parseSingleDateToken(explicitMatch[1], referenceNow).iso
    const end = parseSingleDateToken(explicitMatch[2], referenceNow).iso
    if (start && end) {
      const [from, to] = start <= end ? [start, end] : [end, start]
      return {
        from,
        to,
        label: `من ${from} إلى ${to}`,
        strippedQuery: normalized.replace(explicitMatch[0], ' ').replace(/\s+/g, ' ').trim(),
      }
    }
  }

  // Pattern 2: Two standalone numeric dates in text (e.g. "2026-01-01 ... 2026-12-08")
  const allNumericDates = [...normalized.matchAll(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/g)]
  if (allNumericDates.length >= 2) {
    const d1 = parseSingleDateToken(allNumericDates[0][1], referenceNow).iso
    const d2 = parseSingleDateToken(allNumericDates[1][1], referenceNow).iso
    if (d1 && d2) {
      const [from, to] = d1 <= d2 ? [d1, d2] : [d2, d1]
      let stripped = normalized
      for (const m of allNumericDates.slice(0, 2)) stripped = stripped.replace(m[0], ' ')
      stripped = stripped.replace(/(?:من|إلى|الى|حتى|تاريخ|بتاريخ|لغاية)/g, ' ').replace(/\s+/g, ' ').trim()
      return { from, to, label: `من ${from} إلى ${to}`, strippedQuery: stripped }
    }
  } else if (allNumericDates.length === 1) {
    const d1 = parseSingleDateToken(allNumericDates[0][1], referenceNow).iso
    if (d1) {
      const hasSince = /من\s*(?:تاريخ)?\s*/.test(normalized)
      const hasUntil = /(?:إلى|الى|حتى)\s*(?:تاريخ)?/.test(normalized) && !hasSince
      const from = hasUntil ? undefined : d1
      const to = hasUntil ? d1 : hasSince ? todayIso : d1
      const stripped = normalized
        .replace(allNumericDates[0][0], ' ')
        .replace(/(?:من\s+تاريخ|إلى\s+تاريخ|الى\s+تاريخ|بتاريخ|تاريخ)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      return {
        from,
        to,
        label: from && to ? (from === to ? `بتاريخ ${from}` : `من ${from} إلى ${to}`) : `حتى ${to}`,
        strippedQuery: stripped,
      }
    }
  }

  // Pattern 3: Relative Arabic time phrases
  const relativePhrases: { regex: RegExp; build: () => ParsedDateRange }[] = [
    {
      regex: /(?:خلال|في|عن|من)?\s*(?:هذا\s+الشهر|الشهر\s+الحالي)/,
      build: () => {
        const range = getDateRange('month', referenceNow)
        return { ...range, label: 'هذا الشهر' }
      },
    },
    {
      regex: /(?:خلال|في|عن)?\s*(?:الشهر\s+الماضي|الشهر\s+السابق)/,
      build: () => {
        const prev = new Date(referenceNow.getFullYear(), referenceNow.getMonth() - 1, 1)
        const range = getDateRange('month', prev)
        return { ...range, label: 'الشهر الماضي' }
      },
    },
    {
      regex: /(?:خلال|في|عن)?\s*(?:هذا\s+الاسبوع|الاسبوع\s+الحالي|اخر\s+7\s+ايام|اخر\s+اسبوع)/,
      build: () => {
        const start = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 6)
        return { from: localIsoDate(start), to: todayIso, label: 'آخر 7 أيام' }
      },
    },
    {
      regex: /(?:خلال|في|عن)?\s*(?:الاسبوع\s+الماضي|الاسبوع\s+السابق)/,
      build: () => {
        const end = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 7)
        const start = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 13)
        return { from: localIsoDate(start), to: localIsoDate(end), label: 'الأسبوع الماضي' }
      },
    },
    {
      regex: /(?:خلال|في|عن)?\s*(?:اخر\s+30\s+يوم|اخر\s+شهر)/,
      build: () => {
        const start = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 29)
        return { from: localIsoDate(start), to: todayIso, label: 'آخر 30 يوماً' }
      },
    },
    {
      regex: /(?:خلال|في|عن)?\s*(?:هذه\s+السنه|هذا\s+العام|السنه\s+الحاليه)/,
      build: () => {
        const range = getDateRange('year', referenceNow)
        return { ...range, label: 'هذه السنة' }
      },
    },
    {
      regex: /(?:خلال|في|عن)?\s*(?:السنه\s+الماضيه|العام\s+الماضي)/,
      build: () => {
        const prev = new Date(referenceNow.getFullYear() - 1, 0, 1)
        const range = getDateRange('year', prev)
        return { ...range, label: 'السنة الماضية' }
      },
    },
    {
      regex: /\b(?:امس|البارحه)\b/,
      build: () => {
        const y = new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate() - 1)
        const iso = localIsoDate(y)
        return { from: iso, to: iso, label: 'أمس' }
      },
    },
    {
      regex: /\b(?:اليوم)\b/,
      build: () => ({ from: todayIso, to: todayIso, label: 'اليوم' }),
    },
  ]

  for (const item of relativePhrases) {
    const matched = normAr.match(item.regex)
    if (matched) {
      const range = item.build()
      return {
        ...range,
        strippedQuery: normAr.replace(matched[0], ' ').replace(/\s+/g, ' ').trim(),
      }
    }
  }

  return { strippedQuery: normalized }
}

function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = temp
    }
  }
  return dp[n]
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  const maxLen = Math.max(a.length, b.length)
  if (maxLen <= 2) return a === b ? 1 : 0
  return 1 - levenshtein(a, b) / maxLen
}

const STOP_PHRASES = [
  'ارسل لي', 'ارسلي', 'ارسلي لي', 'أرسل لي', 'أرسلي', 'ارسل', 'أرسل',
  'اعرض لي', 'اعرض', 'اظهر لي', 'اظهر', 'أظهر', 'اعطني', 'أعطني', 'هات', 'جيب', 'جب لي', 'ورني',
  'ابحث عن', 'ابحث لي عن', 'بحث عن', 'دور على', 'طلع لي', 'شوف لي',
  'بيانات وحساب', 'بيانات و حساب', 'حساب وبيانات', 'كشف حساب', 'ملخص حساب', 'كشف', 'ملخص', 'تقرير',
  'بيانات', 'تفاصيل', 'معلومات', 'حساب', 'رصيد', 'معاملات', 'حركات', 'ديون', 'فواتير', 'سندات',
  'الشخص المدعو', 'الشخص', 'العميل', 'الزبون', 'المورد', 'الموظف', 'الأخ', 'الاخ', 'السيد', 'الاستاذ',
  'كم باقي على', 'كم باقي ل', 'كم على', 'كم عند', 'كم له', 'كم رصيد', 'كم حساب',
  'لو سمحت', 'من فضلك', 'كامل', 'مفصل', 'تفصيلي', 'سريع',
]

export function cleanPersonCandidateQuery(strippedQuery: string): string {
  let clean = normalizeArabicText(normalizeDigits(strippedQuery))
  // Strip connector words before dates/ranges
  clean = clean.replace(/\b(?:من تاريخ|الى تاريخ|إلى تاريخ|بتاريخ|تاريخ|من|الى|إلى|حتى|عن|في|خلال)\b/g, ' ')
  for (const phrase of STOP_PHRASES) {
    const normPhrase = normalizeArabicText(phrase)
    clean = clean.replace(new RegExp(`(^|\\s)${normPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'g'), ' ')
  }
  // Remove stray punctuation & single-letter noise like و
  clean = clean.replace(/[،,.؟?!:؛()[\]"']/g, ' ').replace(/(^|\s)و(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()
  return clean
}

export function matchPeopleInQuery(people: Person[], rawQuery: string, strippedDateQuery: string): {
  matches: { person: Person; score: number }[]
  candidateName: string
} {
  const normFull = normalizeArabicText(normalizeDigits(strippedDateQuery))
  const candidate = cleanPersonCandidateQuery(strippedDateQuery)
  const rawCandidate = cleanPersonCandidateQuery(rawQuery)
  const queryText = candidate || rawCandidate
  const queryTokens = queryText.split(' ').filter((t) => t.length >= 2)
  const phoneDigits = normalizeDigits(strippedDateQuery).replace(/[^\d]/g, '')

  const scored: { person: Person; score: number }[] = []

  for (const person of people) {
    const normName = normalizeArabicText(person.name)
    const normCode = normalizeArabicText(person.code ?? '')
    const normPhone = person.phone.replace(/[^\d]/g, '')
    let score = 0

    // 1. Direct code or phone hit in query
    if (normCode && normFull.includes(normCode)) score = Math.max(score, 100)
    if (normPhone && phoneDigits.length >= 5 && phoneDigits.includes(normPhone)) score = Math.max(score, 98)

    // 2. Full person name appears verbatim inside user query
    if (normName && normFull.includes(normName)) {
      score = Math.max(score, 97 + Math.min(3, normName.split(' ').length))
    }

    // 3. Candidate vs person name comparison
    if (queryText) {
      if (normName === queryText) score = Math.max(score, 100)
      else if (normName.startsWith(queryText)) score = Math.max(score, 88)
      else if (normName.includes(queryText)) score = Math.max(score, 80)
      else if (queryText.includes(normName) && normName.length >= 3) score = Math.max(score, 85)
    }

    // 4. Token-level & fuzzy similarity matching (handles "فلان بن فلان", partial names, typos)
    if (queryTokens.length > 0) {
      const personTokens = normName.split(' ').filter((t) => t.length >= 2)
      let matchedTokens = 0
      let similaritySum = 0
      for (const qt of queryTokens) {
        let bestSim = 0
        for (const pt of personTokens) {
          if (pt === qt) { bestSim = 1; break }
          if (pt.startsWith(qt) || qt.startsWith(pt)) bestSim = Math.max(bestSim, 0.9)
          else bestSim = Math.max(bestSim, tokenSimilarity(qt, pt))
        }
        if (bestSim >= 0.72) {
          matchedTokens += 1
          similaritySum += bestSim
        }
      }
      if (matchedTokens > 0) {
        const coverage = matchedTokens / queryTokens.length
        const personCoverage = matchedTokens / Math.max(1, personTokens.length)
        const tokenScore = Math.round(coverage * 55 + personCoverage * 25 + (similaritySum / queryTokens.length) * 15)
        if (matchedTokens === queryTokens.length) {
          score = Math.max(score, Math.max(76, tokenScore))
        } else if (coverage >= 0.5 && matchedTokens >= 1) {
          score = Math.max(score, Math.min(72, tokenScore))
        }
      }
    }

    if (score >= 45) {
      if (person.pinned) score += 1
      scored.push({ person, score })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name, 'ar'))
  return { matches: scored, candidateName: queryText }
}

function inDateRange(dateStr: string | undefined, from?: string, to?: string): boolean {
  if (!from && !to) return true
  if (!dateStr) return false
  const day = dateStr.slice(0, 10)
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}

export function buildPersonReport(data: VaultData, person: Person, dateFrom?: string, dateTo?: string, rangeLabel?: string): OfflineAiPersonReport {
  const normPersonName = normalizeArabicText(person.name)

  const belongsToPerson = (personId?: string, nameFallback?: string) => {
    if (personId) return personId === person.id
    if (nameFallback) return normalizeArabicText(nameFallback) === normPersonName
    return false
  }

  const transactions = data.transactions
    .filter((tx) => belongsToPerson(tx.personId, tx.personName) && inDateRange(tx.date, dateFrom, dateTo))
    .sort((a, b) => `${b.date}T${b.time ?? '00:00'}${b.createdAt}`.localeCompare(`${a.date}T${a.time ?? '00:00'}${a.createdAt}`))

  const debts = data.debts
    .filter((debt) => belongsToPerson(debt.personId, debt.personName) && inDateRange(debt.date, dateFrom, dateTo))
    .sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`))

  const invoices = data.invoices
    .filter((inv) => belongsToPerson(inv.customerPersonId, inv.customer) && inDateRange(inv.date, dateFrom, dateTo))
    .sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`))

  const currencies = Array.from(new Set([
    person.currency || data.settings.defaultCurrency,
    ...transactions.map((tx) => transactionCurrency(data, tx)),
    ...debts.map((d) => d.currency ?? accountCurrency(data, d.accountId)),
    ...invoices.map((inv) => inv.currency ?? accountCurrency(data, inv.accountId)),
  ]))

  const summaries: PersonStatementPeriodSummary[] = currencies.map((currency) => {
    const activeTx = transactions.filter((tx) => tx.status !== 'reversed' && transactionCurrency(data, tx) === currency)
    let inflow = 0
    let outflow = 0
    for (const tx of activeTx) {
      const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
      if (delta > 0) inflow += delta
      else if (delta < 0) outflow += Math.abs(delta)
    }

    const currDebts = debts.filter((d) => !d.reversed && (d.currency ?? accountCurrency(data, d.accountId)) === currency)
    const debtsAddedReceivable = roundMoney(currDebts.filter((d) => d.direction === 'receivable').reduce((s, d) => s + d.originalAmount, 0))
    const debtsAddedPayable = roundMoney(currDebts.filter((d) => d.direction === 'payable').reduce((s, d) => s + d.originalAmount, 0))

    // Also include debt payments falling inside the date range for any of this person's debts
    let paymentsReceived = 0
    let paymentsMade = 0
    for (const d of data.debts) {
      if (!belongsToPerson(d.personId, d.personName) || d.reversed) continue
      if ((d.currency ?? accountCurrency(data, d.accountId)) !== currency) continue
      for (const p of d.payments) {
        if (p.reversed || !inDateRange(p.date, dateFrom, dateTo)) continue
        if (d.direction === 'receivable') paymentsReceived += p.amount
        else paymentsMade += p.amount
      }
    }

    return {
      currency,
      inflow: roundMoney(inflow),
      outflow: roundMoney(outflow),
      netMovement: roundMoney(inflow - outflow),
      debtsAddedReceivable,
      debtsAddedPayable,
      paymentsReceived: roundMoney(paymentsReceived),
      paymentsMade: roundMoney(paymentsMade),
      currentNetBalance: personBalance(data, person.id, currency),
    }
  })

  const effectiveRangeLabel = rangeLabel || (dateFrom && dateTo ? `من ${dateFrom} إلى ${dateTo}` : dateFrom ? `من ${dateFrom}` : dateTo ? `حتى ${dateTo}` : 'كامل السجل')

  const lines: string[] = [
    `كشف حساب وبيانات الشخص — تطبيق سند`,
    `الاسم: ${person.name}${person.code ? ` (${person.code})` : ''}`,
    person.phone ? `الهاتف: ${person.phone}` : '',
    person.category ? `التصنيف: ${person.category}` : '',
    `الفترة: ${effectiveRangeLabel}`,
    `────────────────────`,
  ].filter(Boolean)

  for (const s of summaries) {
    const balanceState = s.currentNetBalance > 0
      ? `مستحق لك عليه: ${formatMoney(s.currentNetBalance, s.currency, data.settings.numberFormat)}`
      : s.currentNetBalance < 0
      ? `مستحق له عليك: ${formatMoney(Math.abs(s.currentNetBalance), s.currency, data.settings.numberFormat)}`
      : `الرصيد متصفر (0)`
    lines.push(
      `العملة (${s.currency}):`,
      `• الرصيد الصافي الحالي: ${balanceState}`,
      `• وارد خلال الفترة: ${formatMoney(s.inflow, s.currency, data.settings.numberFormat)}`,
      `• صادر خلال الفترة: ${formatMoney(s.outflow, s.currency, data.settings.numberFormat)}`,
      s.debtsAddedReceivable > 0 ? `• ديون مسجلة له (مستحقة لك): ${formatMoney(s.debtsAddedReceivable, s.currency, data.settings.numberFormat)}` : '',
      s.debtsAddedPayable > 0 ? `• ديون مسجلة عليه (مستحقة عليك): ${formatMoney(s.debtsAddedPayable, s.currency, data.settings.numberFormat)}` : '',
    )
  }

  if (transactions.length > 0) {
    lines.push(`────────────────────`, `الحركات المالية (${transactions.length}):`)
    transactions.slice(0, 20).forEach((tx, idx) => {
      const curr = transactionCurrency(data, tx)
      const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
      const sign = delta > 0 ? '+' : delta < 0 ? '-' : ''
      lines.push(`${idx + 1}. [${tx.date}] ${tx.description || tx.category} : ${sign}${formatMoney(tx.amount, curr, data.settings.numberFormat)}${tx.status === 'reversed' ? ' (معكوسة)' : ''}`)
    })
    if (transactions.length > 20) lines.push(`... و${transactions.length - 20} حركات أخرى`)
  } else {
    lines.push(`لا توجد حركات مالية مسجلة في هذه الفترة.`)
  }

  return {
    person,
    dateFrom,
    dateTo,
    rangeLabel: effectiveRangeLabel,
    transactions,
    debts,
    invoices,
    summaries,
    shareText: lines.filter(Boolean).join('\n'),
  }
}

export function runOfflineAssistantQuery(data: VaultData, rawQuery: string, referenceNow = new Date()): OfflineAiResponse {
  const trimmed = rawQuery.trim()
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const createdAt = referenceNow.toISOString()

  if (!trimmed) {
    return {
      id,
      query: rawQuery,
      kind: 'help',
      title: 'مرحباً بك في مساعد سند الذكي (أوفلاين 100%)',
      summary: 'يمكنني استخراج بيانات أي شخص وكشف حسابه بين أي تاريخين، أو تلخيص الأرصدة والديون والفواتير وفحص سلامة البيانات محلياً دون إنترنت.',
      suggestions: buildDefaultSuggestions(data),
      createdAt,
    }
  }

  const parsedRange = parseArabicDateRange(trimmed, referenceNow)
  const norm = normalizeArabicText(normalizeDigits(trimmed))

  // 1. Detect explicit Integrity Audit request
  if (/(فحص\s+(?:ال)?سلام|تدقيق|هل\s+يوجد\s+خط|اخطاء\s+الحساب|مراجعه\s+الخزنه)/.test(norm)) {
    const report = runIntegrityAudit(data)
    return {
      id,
      query: trimmed,
      kind: 'integrity_audit',
      title: 'نتيجة فحص سلامة الخزنة والقيود',
      summary: report.healthy
        ? `جميع الأرصدة والقيود سليمة ومتطابقة تماماً (${report.summary.transactions} حركة، ${report.summary.debts} دين، ${report.summary.invoices} مستند).`
        : `تم رصد ${report.summary.issuesCount} ملاحظات تحتاج مراجعة أو إصلاحاً تلقائياً من الإعدادات.`,
      integrityReport: report,
      suggestions: buildDefaultSuggestions(data),
      createdAt,
    }
  }

  // 2. Try matching a Person FIRST if user mentions a person or asks for person statement/data
  const { matches, candidateName } = matchPeopleInQuery(data.people, trimmed, parsedRange.strippedQuery)
  const looksLikePersonIntent = /(شخص|عميل|زبون|مورد|فلان|بيانات|كشف|حساب\s+|ارسل|أرسل|اعرض|جيب|هات|كم\s+باقي|كم\s+على|كم\s+عند|كم\s+ل)/.test(norm)

  if (matches.length > 0 && (matches[0].score >= 70 || (looksLikePersonIntent && matches[0].score >= 45))) {
    const top = matches[0].person
    const alternatives = matches.slice(1, 5).map((m) => m.person)
    const report = buildPersonReport(data, top, parsedRange.from, parsedRange.to, parsedRange.label)
    const primarySummary = report.summaries[0]
    const balText = primarySummary
      ? primarySummary.currentNetBalance > 0
        ? `رصيده الحالي: مستحق لك عليه ${formatMoney(primarySummary.currentNetBalance, primarySummary.currency, data.settings.numberFormat)}`
        : primarySummary.currentNetBalance < 0
        ? `رصيده الحالي: مستحق له عليك ${formatMoney(Math.abs(primarySummary.currentNetBalance), primarySummary.currency, data.settings.numberFormat)}`
        : 'رصيده الحالي متصفر'
      : ''

    return {
      id,
      query: trimmed,
      kind: 'person_statement',
      title: `كشف حساب وبيانات: ${top.name}`,
      summary: `${report.rangeLabel} · ${report.transactions.length} حركة و${report.debts.length} دين و${report.invoices.length} مستند${balText ? ` · ${balText}` : ''}.`,
      dateRange: parsedRange,
      personReport: report,
      alternativePeople: alternatives,
      createdAt,
    }
  }

  // 3. Overdue or active debts query
  if (/(ديون\s+متاخر|الديون\s+المتاخر|ديون\s+مستحق|المتاخره)/.test(norm) && matches.length === 0) {
    const overdue = data.debts.filter((d) => !d.reversed && debtStatus(d, localIsoDate(referenceNow)) === 'overdue')
    const totals = debtTotals(data, data.settings.defaultCurrency)
    return {
      id,
      query: trimmed,
      kind: 'overdue_debts',
      title: 'تحليل الديون المتأخرة والمستحقة',
      summary: overdue.length
        ? `يوجد ${overdue.length} دين متأخر عن موعد الاستحقاق. إجمالي المستحق لك: ${formatMoney(totals.receivable, data.settings.defaultCurrency, data.settings.numberFormat)}، والمستحق عليك: ${formatMoney(totals.payable, data.settings.defaultCurrency, data.settings.numberFormat)}.`
        : `لا توجد ديون متأخرة حالياً. إجمالي المستحق لك: ${formatMoney(totals.receivable, data.settings.defaultCurrency, data.settings.numberFormat)}.`,
      overdueDebts: overdue,
      createdAt,
    }
  }

  // 4. Unpaid invoices query
  if (/(فواتير\s+غير|غير\s+مسدد|غير\s+مدفوع|الفواتير|السندات)/.test(norm) && matches.length === 0) {
    const unpaid = data.invoices.filter((inv) => inv.status !== 'paid')
    return {
      id,
      query: trimmed,
      kind: 'unpaid_invoices',
      title: 'الفواتير والسندات غير المسددة',
      summary: unpaid.length
        ? `تم العثور على ${unpaid.length} فاتورة أو سند بانتظار التحصيل أو السداد.`
        : 'جميع الفواتير والسندات المسجلة مسددة بالكامل.',
      unpaidInvoices: unpaid,
      createdAt,
    }
  }

  // 5. Account balances query
  if (/(كم\s+رصيد|الارصده|الأرصدة|الصندوق|المحافظ|رصيدي|الحسابات\s+الماليه)/.test(norm) && matches.length === 0) {
    const currencyTotals = balancesByCurrency(data)
    const accountsBreakdown = data.accounts
      .filter((acc) => !acc.archived)
      .sort((a, b) => a.order - b.order)
      .map((account) => ({
        account,
        balances: accountCurrencies(account).map((currency) => ({ currency, balance: accountBalance(data, account, currency) })),
      }))
    const main = currencyTotals[0]
    return {
      id,
      query: trimmed,
      kind: 'balances',
      title: 'ملخص أرصدة الحسابات والصناديق',
      summary: main
        ? `إجمالي الرصيد بالعملة الافتراضية (${main.currency}): ${formatMoney(main.balance, main.currency, data.settings.numberFormat)} عبر ${accountsBreakdown.length} حساب نشط.`
        : `عدد الحسابات النشطة: ${accountsBreakdown.length}.`,
      accountsBreakdown,
      currencyTotals,
      createdAt,
    }
  }

  // 6. Period summary / financial overview
  if (/(ملخص|تقرير|مصروفات|ايرادات|حركه\s+النقد|مقارنه)/.test(norm) || (parsedRange.from && parsedRange.to && !candidateName)) {
    const fallbackRange = getDateRange('month', referenceNow)
    const from = parsedRange.from ?? fallbackRange.from
    const to = parsedRange.to ?? fallbackRange.to
    const label = parsedRange.label ?? 'هذا الشهر'
    const currency = data.settings.defaultCurrency
    const movement = periodMovement(data, from, to, { currency })
    const catMap = new Map<string, number>()
    for (const tx of movement.transactions) {
      if (!transactionOutputs(tx) && !transactionInputs(tx)) continue
      const cat = tx.category || 'غير مصنف'
      catMap.set(cat, roundMoney((catMap.get(cat) ?? 0) + tx.amount))
    }
    const topCategories = [...catMap.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)

    return {
      id,
      query: trimmed,
      kind: 'period_summary',
      title: `ملخص الحركة المالية (${label})`,
      summary: `من ${from} إلى ${to}: إجمالي الوارد ${formatMoney(movement.input, currency, data.settings.numberFormat)}، الصادر ${formatMoney(movement.output, currency, data.settings.numberFormat)}، والصافي ${formatMoney(movement.net, currency, data.settings.numberFormat)} (${movement.transactions.length} حركة).`,
      dateRange: { from, to, label },
      periodStats: {
        currency,
        input: movement.input,
        output: movement.output,
        net: movement.net,
        count: movement.transactions.length,
        topCategories,
      },
      createdAt,
    }
  }

  // 7. If user explicitly asked about a person name that doesn't exist
  if (looksLikePersonIntent && candidateName.length >= 2 && matches.length === 0) {
    return {
      id,
      query: trimmed,
      kind: 'person_not_found',
      title: `لم يُعثر على شخص مطابق لـ «${candidateName}»`,
      summary: data.people.length
        ? `تأكد من الاسم أو اختر من الأشخاص المسجلين أدناه (${data.people.length} أشخاص مسجلين).`
        : 'قائمة الأشخاص فارغة حالياً. أضف الشخص أولاً من قسم «الأشخاص والحسابات» ثم اطلب بياناته هنا.',
      alternativePeople: data.people.filter((p) => !p.archived).slice(0, 6),
      suggestions: buildDefaultSuggestions(data),
      createdAt,
    }
  }

  // 8. General smart offline vault search fallback
  const searchTerm = candidateName || trimmed
  const searchResults = searchVault(data, {
    query: searchTerm,
    dateFrom: parsedRange.from,
    dateTo: parsedRange.to,
    limit: 25,
  })

  return {
    id,
    query: trimmed,
    kind: 'search_results',
    title: `نتائج البحث الذكي السريع`,
    summary: searchResults.length
      ? `تم العثور على ${searchResults.length} نتيجة مطابقة داخل الخزنة المحلية${parsedRange.label ? ` (${parsedRange.label})` : ''}.`
      : `لم يتم العثور على سجلات مطابقة لعبارة «${searchTerm}». جرّب اختيار أحد الأمثلة الجاهزة أدناه.`,
    dateRange: parsedRange,
    searchResults,
    suggestions: buildDefaultSuggestions(data),
    createdAt,
  }
}

export function buildDefaultSuggestions(data: VaultData): string[] {
  const firstPerson = data.people.find((p) => !p.archived)
  const personName = firstPerson?.name ?? 'أحمد محمد'
  const today = localIsoDate(new Date())
  const monthStart = getDateRange('month').from
  return [
    `أرسل لي بيانات وحساب الشخص ${personName} من تاريخ ${monthStart} إلى تاريخ ${today}`,
    `كشف حساب ${personName} هذا الشهر`,
    'كم أرصدة الحسابات والصندوق الآن؟',
    'أظهر الديون المتأخرة والمستحقة',
    'ملخص الإيرادات والمصروفات هذا الشهر',
    'فحص سلامة الحسابات والقيود',
  ]
}
