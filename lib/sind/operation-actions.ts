'use client'

import type { Transaction, TransactionKind, VaultData } from './types'
import type { DateRangeOperation, DateRangeOperationCategory } from './batch'
import { formatDate, formatMoney, transactionCurrency, transactionDelta } from './calculations'
import { renderOperationsPdf, triggerBlobDownload } from './invoice-pdf'

export const OPERATION_KIND_LABELS: Record<TransactionKind, string> = {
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

export function canEditOrDeleteOperation(data: VaultData, tx: Transaction): boolean {
  const editableKinds: TransactionKind[] = [
    'income',
    'expense',
    'remittance-in',
    'remittance-out',
    'deposit',
    'withdrawal',
    'correction',
    'note',
    'other',
  ]
  const wasReversed = tx.status === 'reversed' || data.transactions.some((item) => item.reversalOf === tx.id)
  return (
    editableKinds.includes(tx.kind) &&
    !tx.debtId &&
    !tx.invoiceId &&
    !tx.transferId &&
    !tx.reversalOf &&
    !wasReversed
  )
}

export function operationLinkedHint(tx: Transaction): string | null {
  if (tx.debtId) return 'مرتبطة بدين'
  if (tx.invoiceId) return 'مرتبطة بفاتورة'
  if (tx.transferId) return 'تحويل داخلي'
  if (tx.reversalOf) return 'قيد عكسي'
  if (tx.status === 'reversed') return 'معكوسة بقيد تصحيحي'
  return null
}

export function formatOperationShareText(data: VaultData, tx: Transaction): string {
  const currency = transactionCurrency(data, tx)
  const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : ''
  const accountName = data.accounts.find((a) => a.id === (tx.accountId ?? data.accounts[0]?.id))?.name ?? 'الحساب الرئيسي'
  const relatedAccount = tx.relatedAccountId
    ? data.accounts.find((a) => a.id === tx.relatedAccountId)?.name
    : undefined
  const methodLabel = tx.method === 'cash' ? 'نقداً' : tx.method === 'transfer' ? 'تحويل' : 'آجل'
  const formattedDate = formatDate(
    `${tx.date}T${tx.time ?? '12:00'}`,
    { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
    data.settings.dateFormat,
  )
  const owner = data.settings.organizationName?.trim() || data.profile.displayName?.trim() || ''

  const lines = [
    '🧾 إيصال عملية — تطبيق سند',
    owner ? `الجهة: ${owner}` : '',
    '──────────────────',
    `النوع: ${OPERATION_KIND_LABELS[tx.kind]}`,
    `المبلغ: ${sign}${formatMoney(tx.amount, currency, data.settings.numberFormat)}`,
    `الحساب: ${accountName}`,
    relatedAccount ? `الحساب المقابل: ${relatedAccount}` : '',
    tx.personName ? `الطرف / الشخص: ${tx.personName}` : '',
    tx.description ? `البيان: ${tx.description}` : '',
    tx.category ? `التصنيف: ${tx.category}` : '',
    `طريقة الدفع: ${methodLabel}`,
    `التاريخ: ${formattedDate}`,
    tx.reference ? `المرجع: ${tx.reference}` : '',
    tx.note ? `ملاحظات: ${tx.note}` : '',
    tx.status === 'reversed' ? 'الحالة: معكوسة بقيد تصحيحي' : '',
  ].filter(Boolean)

  return lines.join('\n')
}

export async function shareOperation(
  data: VaultData,
  tx: Transaction,
): Promise<'shared' | 'copied' | 'cancelled'> {
  const title = `${OPERATION_KIND_LABELS[tx.kind]} — تطبيق سند`
  const text = formatOperationShareText(data, tx)

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return 'copied'
  }

  // Fallback copy via hidden textarea
  if (typeof document !== 'undefined') {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.focus()
    area.select()
    try {
      document.execCommand('copy')
      return 'copied'
    } finally {
      area.remove()
    }
  }

  throw new Error('المشاركة غير مدعومة على هذا الجهاز.')
}

export async function exportOperationPdf(
  data: VaultData,
  tx: Transaction,
  options?: { tryShare?: boolean; accent?: 'rose' | 'blue' },
): Promise<'downloaded' | 'shared' | 'cancelled'> {
  const currency = transactionCurrency(data, tx)
  const resolvedAccountId = tx.accountId ?? data.accounts[0]?.id ?? ''
  const accountName = data.accounts.find((a) => a.id === resolvedAccountId)?.name ?? 'الحساب الرئيسي'
  const accent: 'rose' | 'blue' = options?.accent ?? (data.settings.accentTheme === 'navy' ? 'blue' : 'rose')
  const title = `سند ${OPERATION_KIND_LABELS[tx.kind]}${tx.personName ? ` · ${tx.personName}` : ''}`
  const categoryGroup: Exclude<DateRangeOperationCategory, 'all'> =
    tx.kind === 'income' || tx.kind === 'deposit'
      ? 'income'
      : tx.kind === 'expense' || tx.kind === 'withdrawal' || tx.kind === 'fee'
        ? 'expense'
        : tx.kind.startsWith('debt') || tx.kind.startsWith('repayment')
          ? 'debt'
          : tx.kind.startsWith('remittance') || tx.kind.startsWith('transfer')
            ? 'remittance'
            : 'other'
  const operationRecord: DateRangeOperation = {
    id: tx.id,
    date: tx.date,
    time: tx.time ?? '12:00',
    kind: tx.kind,
    kindLabel: OPERATION_KIND_LABELS[tx.kind],
    categoryGroup,
    accountId: resolvedAccountId,
    accountName,
    currency,
    amount: tx.amount,
    signedDelta: transactionDelta(tx.kind, tx.amount, tx.direction),
    personId: tx.personId,
    personName: tx.personName,
    description: tx.description || tx.category || OPERATION_KIND_LABELS[tx.kind],
    note: tx.note ?? '',
    reference: tx.reference,
    debtId: tx.debtId,
    invoiceId: tx.invoiceId,
    method: tx.method,
  }

  const { blob, filename } = await renderOperationsPdf(data, {
    operations: [operationRecord],
    title,
    accountName,
    dateFrom: tx.date,
    dateTo: tx.date,
    currency,
    accent,
    documentType: 'receipt',
    notes: tx.note?.trim() || undefined,
  })

  if (options?.tryShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const pdfFile = new File([blob], filename, { type: 'application/pdf' })
      if (!navigator.canShare || navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title,
          text: formatOperationShareText(data, tx),
          files: [pdfFile],
        })
        return 'shared'
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled'
      }
      // Fall through to standard download
    }
  }

  triggerBlobDownload(blob, filename)
  return 'downloaded'
}
