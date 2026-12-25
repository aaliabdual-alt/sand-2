'use client'

import {
  Archive,
  ArrowLeftRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Landmark,
  Pencil,
  Plus,
  Smartphone,
  WalletCards,
} from 'lucide-react'
import type { CSSProperties, DragEvent } from 'react'
import type { FinancialAccount, VaultData } from '@/lib/sind/types'
import { accountBalance, accountCurrencies, formatMoney, roundMoney, transactionCurrency } from '@/lib/sind/calculations'
import { CardArcPattern } from './card-arc-pattern'

const accountIcons = {
  cash: WalletCards,
  box: Banknote,
  bank: Landmark,
  wallet: Smartphone,
} as const

const accountLabels = {
  cash: 'نقدي',
  box: 'صندوق',
  bank: 'بنك',
  wallet: 'محفظة',
} as const

export function AccountCard({
  account,
  data,
  isActive,
  canTransfer = false,
  onStatement,
  onEdit,
  onQuickTransaction,
  onTransfer,
  onArchive,
  onColorPick,
  onHide,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
}: {
  account: FinancialAccount
  data: VaultData
  isActive?: boolean
  canTransfer?: boolean
  onStatement: () => void
  onEdit: () => void
  onQuickTransaction?: () => void
  onTransfer?: () => void
  onArchive?: () => void
  onColorPick?: () => void
  onHide?: () => void
  onMove?: (direction: -1 | 1) => void
  onDragStart?: (event: DragEvent<HTMLElement>) => void
  onDragOver?: (event: DragEvent<HTMLElement>) => void
  onDrop?: (event: DragEvent<HTMLElement>) => void
}) {
  const Icon = accountIcons[account.type]
  const balance = accountBalance(data, account)
  const secondaryBalances = accountCurrencies(account)
    .filter((currency) => currency !== account.currency)
    .map((currency) => ({ currency, balance: accountBalance(data, account, currency) }))
  const accountTransactions = data.transactions.filter(
    (transaction) =>
      transaction.status !== 'reversed' &&
      (transaction.accountId ?? data.accounts[0]?.id) === account.id &&
      transactionCurrency(data, transaction) === account.currency,
  )
  const reversalAdjustments = accountTransactions
    .filter((transaction) => transaction.kind === 'correction' && transaction.reversalOf)
    .reduce(
      (totals, correction) => {
        const original = data.transactions.find((transaction) => transaction.id === correction.reversalOf)
        if (!original || (original.accountId ?? data.accounts[0]?.id) !== account.id || transactionCurrency(data, original) !== account.currency) {
          return totals
        }
        if (original.kind === 'income') totals.income += correction.amount
        if (original.kind === 'expense' || original.kind === 'fee') totals.expenses += correction.amount
        return totals
      },
      { income: 0, expenses: 0 },
    )
  const income = roundMoney(
    Math.max(
      0,
      accountTransactions
        .filter((transaction) => transaction.kind === 'income')
        .reduce((sum, transaction) => sum + transaction.amount, 0) - reversalAdjustments.income,
    ),
  )
  const expenses = roundMoney(
    Math.max(
      0,
      accountTransactions
        .filter((transaction) => transaction.kind === 'expense' || transaction.kind === 'fee')
        .reduce((sum, transaction) => sum + transaction.amount, 0) - reversalAdjustments.expenses,
    ),
  )

  return (
    <article
      className={`acc-card-v2 ${isActive ? 'is-active' : ''} ${account.archived ? 'is-archived' : ''}`}
      style={{ '--account-color': '#dc0a32' } as CSSProperties}
      onDragOver={onDragOver}
      onDrop={onDrop}
      aria-label={`${account.name}، رصيد ${formatMoney(balance, account.currency, data.settings.numberFormat)}`}
    >
      <CardArcPattern className="acc-card-v2-arc" />
      <div className="acc-card-v2-head">
        <div className="acc-card-v2-identity">
          <span className="acc-card-v2-icon" aria-hidden="true"><Icon size={18} /></span>
          <div className="acc-card-v2-titles">
            <strong title={account.name}>{account.name}</strong>
            <small>
              {accountLabels[account.type]} · {account.currency === 'YER' ? 'ر.ي' : account.currency}
              {account.hidden && !account.archived ? ' · مخفي' : ''}
              {account.archived ? ' · مؤرشف' : ''}
            </small>
          </div>
        </div>
        <div className="acc-card-v2-tools">
          {onHide && !account.archived && (
            <button type="button" onClick={onHide} aria-label={`${account.hidden ? 'إظهار' : 'إخفاء'} ${account.name}`} title={account.hidden ? 'إظهار' : 'إخفاء'}>
              {account.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          )}
          {onArchive && (
            <button type="button" onClick={onArchive} aria-label={`${account.archived ? 'استعادة' : 'أرشفة'} ${account.name}`} title={account.archived ? 'استعادة' : 'أرشفة'}>
              <Archive size={14} />
            </button>
          )}
          {onMove && !account.archived && (
            <>
              <button type="button" aria-label={`نقل ${account.name} يميناً`} onClick={() => onMove(-1)} title="تقديم">
                <ChevronRight size={14} />
              </button>
              <button type="button" aria-label={`نقل ${account.name} يساراً`} onClick={() => onMove(1)} title="تأخير">
                <ChevronLeft size={14} />
              </button>
              <span
                className="acc-card-v2-grip"
                draggable={Boolean(onDragStart)}
                onDragStart={onDragStart}
                title="اسحب للترتيب"
                aria-hidden={!onDragStart}
              >
                <GripVertical size={14} />
              </span>
            </>
          )}
        </div>
      </div>

      <div className="acc-card-v2-balance-block">
        <span className="acc-card-v2-balance-label">الرصيد الحالي</span>
        <strong className="acc-card-v2-balance" dir="auto">
          {formatMoney(balance, account.currency, data.settings.numberFormat)}
        </strong>
        {account.identifier && <small className="acc-card-v2-id" dir="auto">{account.identifier}</small>}
      </div>

      {secondaryBalances.length > 0 && (
        <div className="acc-card-v2-extra-currencies">
          {secondaryBalances.map(({ currency, balance: currencyBalance }) => (
            <span key={currency}>
              <small>{currency}</small>
              <strong>{formatMoney(currencyBalance, currency, data.settings.numberFormat)}</strong>
            </span>
          ))}
        </div>
      )}

      <div className="acc-card-v2-summary">
        <span className="is-in"><small>الداخل</small><strong>+{formatMoney(income, account.currency, data.settings.numberFormat)}</strong></span>
        <span className="is-out"><small>الخارج</small><strong>−{formatMoney(expenses, account.currency, data.settings.numberFormat)}</strong></span>
      </div>

      <div className="acc-card-v2-actions">
        {!account.archived && onQuickTransaction && (
          <button type="button" className="is-primary" onClick={onQuickTransaction}>
            <Plus size={14} /> حركة
          </button>
        )}
        {!account.archived && canTransfer && onTransfer && (
          <button type="button" onClick={onTransfer}>
            <ArrowLeftRight size={14} /> تحويل
          </button>
        )}
        <button type="button" onClick={onStatement}>
          <FileText size={14} /> كشف
        </button>
        <button type="button" onClick={onEdit} aria-label={`تعديل ${account.name}`}>
          <Pencil size={14} /> تعديل
        </button>
      </div>
    </article>
  )
}
