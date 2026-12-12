import { accountCurrency, formatDate, formatMoney, invoiceTotals, normalizeArabicText, remainingDebt } from './calculations'
import type { VaultData } from './types'
import type { ViewId } from '@/components/sind/view-types'

export type SearchEntityType = 'all' | 'person' | 'debt' | 'transaction' | 'invoice' | 'note' | 'document'

export interface SearchFilterOptions {
  query: string
  entityType?: SearchEntityType
  accountId?: string
  dateFrom?: string
  dateTo?: string
  minAmount?: number
  maxAmount?: number
  sortOrder?: 'desc' | 'asc'
  limit?: number
}

export interface SearchResultItem {
  id: string
  view: ViewId
  entityType: Exclude<SearchEntityType, 'all'>
  kindLabel: string
  title: string
  detail: string
  amount?: number
  currency?: string
  date?: string
  sortKey: string
  score: number
}

export function searchVault(data: VaultData, options: SearchFilterOptions): SearchResultItem[] {
  const normQuery = normalizeArabicText(options.query)
  const entityFilter = options.entityType ?? 'all'
  const minAmt = Number.isFinite(options.minAmount) ? options.minAmount! : undefined
  const maxAmt = Number.isFinite(options.maxAmount) ? options.maxAmount! : undefined
  const results: SearchResultItem[] = []

  const matchesRange = (date?: string, amount?: number) => {
    if (options.dateFrom && (!date || date.slice(0, 10) < options.dateFrom)) return false
    if (options.dateTo && (!date || date.slice(0, 10) > options.dateTo)) return false
    if (minAmt !== undefined && (amount === undefined || amount < minAmt)) return false
    if (maxAmt !== undefined && (amount === undefined || amount > maxAmt)) return false
    return true
  }

  const scoreText = (haystack: string) => {
    if (!normQuery) return 10
    const norm = normalizeArabicText(haystack)
    if (norm === normQuery) return 100
    if (norm.startsWith(normQuery)) return 75
    if (norm.includes(normQuery)) return 50
    const tokens = normQuery.split(' ').filter(Boolean)
    if (tokens.length > 1 && tokens.every((token) => norm.includes(token))) return 35
    return 0
  }

  if (entityFilter === 'all' || entityFilter === 'person') {
    for (const person of data.people) {
      const score = scoreText(`${person.name} ${person.phone} ${person.code ?? ''} ${person.category ?? ''} ${person.address} ${person.notes}`)
      if (score > 0 && matchesRange(person.createdAt.slice(0, 10))) {
        results.push({
          id: person.id,
          view: 'people',
          entityType: 'person',
          kindLabel: person.archived ? 'شخص (مؤرشف)' : 'شخص',
          title: person.name,
          detail: [person.code, person.phone, person.category, person.address].filter(Boolean).join(' · ') || 'حساب شخصي',
          date: person.lastUsedAt ?? person.createdAt,
          sortKey: person.lastUsedAt ?? person.createdAt,
          score,
        })
      }
    }
  }

  if (entityFilter === 'all' || entityFilter === 'debt') {
    for (const debt of data.debts) {
      if (options.accountId && debt.accountId !== options.accountId) continue
      const rem = remainingDebt(debt)
      const curr = debt.currency ?? accountCurrency(data, debt.accountId)
      const score = scoreText(`${debt.personName} ${debt.originalAmount} ${rem} ${debt.date} ${debt.dueDate} ${debt.note}`)
      if (score > 0 && matchesRange(debt.date, rem || debt.originalAmount)) {
        results.push({
          id: debt.id,
          view: 'debts',
          entityType: 'debt',
          kindLabel: debt.direction === 'receivable' ? 'دين مستحق لي' : 'دين مستحق عليّ',
          title: debt.personName,
          detail: `متبقي ${formatMoney(rem, curr, data.settings.numberFormat)}${debt.dueDate ? ` · استحقاق ${formatDate(debt.dueDate, undefined, data.settings.dateFormat)}` : ''}`,
          amount: rem,
          currency: curr,
          date: debt.dueDate || debt.date,
          sortKey: `${debt.date}T${debt.time ?? '12:00'}`,
          score,
        })
      }
    }
  }

  if (entityFilter === 'all' || entityFilter === 'transaction') {
    for (const tx of data.transactions) {
      if (options.accountId && tx.accountId !== options.accountId) continue
      const curr = tx.currency ?? accountCurrency(data, tx.accountId)
      const score = scoreText(`${tx.reference ?? ''} ${tx.description} ${tx.category} ${tx.amount} ${tx.date} ${tx.personName ?? ''} ${tx.note ?? ''}`)
      if (score > 0 && matchesRange(tx.date, tx.amount)) {
        results.push({
          id: tx.id,
          view: 'transactions',
          entityType: 'transaction',
          kindLabel: 'حركة مالية',
          title: tx.description || tx.category || 'حركة مالية',
          detail: [tx.reference, tx.personName, formatDate(`${tx.date}T${tx.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric' }, data.settings.dateFormat)].filter(Boolean).join(' · '),
          amount: tx.amount,
          currency: curr,
          date: tx.date,
          sortKey: `${tx.date}T${tx.time ?? '12:00'}`,
          score,
        })
      }
    }
  }

  if (entityFilter === 'all' || entityFilter === 'invoice') {
    for (const inv of data.invoices) {
      if (options.accountId && inv.accountId !== options.accountId) continue
      const tot = invoiceTotals(inv).total
      const curr = inv.currency ?? accountCurrency(data, inv.accountId)
      const score = scoreText(`${inv.number} ${inv.customer} ${inv.date} ${inv.notes} ${tot}`)
      if (score > 0 && matchesRange(inv.date, tot)) {
        results.push({
          id: inv.id,
          view: 'invoices',
          entityType: 'invoice',
          kindLabel: inv.documentType === 'receipt' ? 'سند قبض' : inv.documentType === 'payment' ? 'سند صرف' : inv.documentType === 'purchase' ? 'فاتورة مشتريات' : 'فاتورة',
          title: `${inv.number} · ${inv.customer}`,
          detail: formatDate(`${inv.date}T${inv.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric' }, data.settings.dateFormat),
          amount: tot,
          currency: curr,
          date: inv.date,
          sortKey: `${inv.date}T${inv.time ?? '12:00'}`,
          score,
        })
      }
    }
  }

  if (entityFilter === 'all' || entityFilter === 'note') {
    for (const note of data.notes) {
      const score = scoreText(`${note.title} ${note.body}`)
      if (score > 0 && matchesRange(note.createdAt.slice(0, 10))) {
        results.push({
          id: note.id,
          view: 'notes',
          entityType: 'note',
          kindLabel: 'ملاحظة مالية',
          title: note.title,
          detail: note.body.slice(0, 80) || 'ملاحظة مرفقة',
          date: note.updatedAt.slice(0, 10),
          sortKey: note.updatedAt,
          score,
        })
      }
    }
  }

  if (entityFilter === 'all' || entityFilter === 'document') {
    for (const doc of data.documents) {
      const score = scoreText(`${doc.name} ${doc.note} ${doc.type}`)
      if (score > 0 && matchesRange(doc.addedAt.slice(0, 10))) {
        results.push({
          id: doc.id,
          view: 'documents',
          entityType: 'document',
          kindLabel: 'مستند',
          title: doc.name,
          detail: doc.note || 'مستند محلي مشفّر',
          date: doc.addedAt.slice(0, 10),
          sortKey: doc.addedAt,
          score,
        })
      }
    }
  }

  const order = options.sortOrder ?? 'desc'
  return results
    .sort((a, b) => {
      if (normQuery && b.score !== a.score) return b.score - a.score
      return order === 'desc' ? b.sortKey.localeCompare(a.sortKey) : a.sortKey.localeCompare(b.sortKey)
    })
    .slice(0, options.limit ?? 40)
}
