'use client'

import {
  Banknote,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  Landmark,
  Palette,
  Pencil,
  Smartphone,
  WalletCards,
} from 'lucide-react'
import type { CSSProperties, DragEvent } from 'react'
import type { FinancialAccount, VaultData } from '@/lib/sind/types'
import { accountBalance, accountCurrencies, formatMoney, roundMoney, transactionCurrency } from '@/lib/sind/calculations'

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
  wallet: 'محفظة إلكترونية',
} as const

export function AccountCard({
  account,
  data,
  isActive,
  onStatement,
  onEdit,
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
  onStatement: () => void
  onEdit: () => void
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
      className={`account-card ${isActive ? 'account-card-active' : ''}`}
      style={{ '--account-color': account.color } as CSSProperties}
      onDragOver={onDragOver}
      onDrop={onDrop}
      aria-label={`${account.name}، رصيد ${formatMoney(balance, account.currency, data.settings.numberFormat)}`}
    >
      <div className="account-card-top">
        <span className="account-card-icon"><Icon size={19} aria-hidden="true" /></span>
        <span className="account-card-type">{accountLabels[account.type]}</span>
        <span className="account-card-currency">{account.currency === 'YER' ? 'ر.ي.' : account.currency}</span>
        {onMove && (
          <span className="account-card-reorder">
            <button type="button" aria-label={`نقل ${account.name} إلى الموضع السابق`} onClick={() => onMove(-1)}>
              <ChevronRight size={14} />
            </button>
            <button type="button" aria-label={`نقل ${account.name} إلى الموضع التالي`} onClick={() => onMove(1)}>
              <ChevronLeft size={14} />
            </button>
            <span
              className="account-drag-handle"
              draggable={Boolean(onDragStart)}
              onDragStart={onDragStart}
              title="اسحب هذا المقبض لترتيب البطاقة"
              aria-hidden={!onDragStart}
            >
              <GripVertical size={16} />
            </span>
          </span>
        )}
      </div>

      <div className="account-card-name" title={account.name}>{account.name}</div>
      {account.identifier && <div className="account-card-identifier" dir="auto">{account.identifier}</div>}
      <div className="account-card-balance-label">الرصيد الحالي</div>
      <strong className="account-card-balance" dir="auto">{formatMoney(balance, account.currency, data.settings.numberFormat)}</strong>

      {secondaryBalances.length > 0 && (
        <div className="account-card-secondary-balances" aria-label="أرصدة العملات الأخرى">
          {secondaryBalances.map(({ currency, balance: currencyBalance }) => (
            <span className="account-card-secondary-balance" key={currency}>
              <small>{currency}</small>
              <strong>{formatMoney(currencyBalance, currency, data.settings.numberFormat)}</strong>
            </span>
          ))}
        </div>
      )}

      <div className="account-card-stats">
        <span><small>الإيرادات</small><strong>+{formatMoney(income, account.currency, data.settings.numberFormat)}</strong></span>
        <span><small>المصروفات</small><strong>−{formatMoney(expenses, account.currency, data.settings.numberFormat)}</strong></span>
      </div>

      <div className="account-card-actions">
        <button type="button" onClick={onStatement}>كشف الحساب</button>
        <button type="button" onClick={onEdit} aria-label={`تعديل ${account.name}`}><Pencil size={15} /> تعديل</button>
        {onColorPick && (
          <button type="button" onClick={onColorPick} aria-label={`لون ${account.name}`} title="تغيير أو إضافة لون">
            <Palette size={15} />
          </button>
        )}
        {onHide && (
          <button type="button" onClick={onHide} aria-label={`${account.hidden ? 'إظهار' : 'إخفاء'} ${account.name}`}>
            {account.hidden ? <Eye size={15} /> : <EyeOff size={15} />}
            <span>{account.hidden ? 'إظهار' : 'إخفاء'}</span>
          </button>
        )}
      </div>
    </article>
  )
}
