'use client'

import { useEffect, useState } from 'react'
import {
  ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, Bot, CalendarClock, CircleDollarSign,
  FilePlus2, Layers, PlusCircle, Scale, TrendingDown, TrendingUp, UserPlus, Wallet,
} from 'lucide-react'
import type { FinancialAccount, TransactionKind, VaultData } from '@/lib/sind/types'
import { balancesByCurrency, currentBalance, debtStatus, debtTotals, formatDate, formatMoney, getDateRange, periodMovement, remainingDebt, transactionCurrency, transactionDelta, transactionInputs, transactionOutputs } from '@/lib/sind/calculations'
import { EmptyState, Panel, StatCard, StatusBadge, Button } from '../ui'
import { AccountsCarousel } from './accounts-carousel'
import type { QuickCreateKind, ViewId } from '../view-types'

export function DashboardPage({
  data,
  onNavigate,
  onQuickCreate,
  onOpenAccountStatement,
  onEditAccount,
  onHideAccount,
  onReorderAccounts,
  onSaveAccountColor,
  onAddCustomColor,
  onRemoveCustomColor,
  onTransferFromAccount,
  onQuickTransactionForAccount,
}: {
  data: VaultData
  onNavigate: (view: ViewId) => void
  onQuickCreate: (kind: QuickCreateKind) => void
  onOpenAccountStatement: (accountId: string) => void
  onEditAccount: (accountId: string) => void
  onHideAccount: (accountId: string) => void
  onReorderAccounts: (fromId: string, toId: string) => void
  onSaveAccountColor: (account: FinancialAccount, color: string) => Promise<void>
  onAddCustomColor: (color: string) => Promise<void>
  onRemoveCustomColor: (color: string) => Promise<void>
  onTransferFromAccount?: (accountId: string) => void
  onQuickTransactionForAccount?: (accountId: string) => void
}) {
  const [greeting, setGreeting] = useState('أهلاً بك')
  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(h < 12 ? 'صباح الخير' : h < 18 ? 'مساء الخير' : 'أهلاً بك')
  }, [])

  const today = new Date()
  const monthRange = getDateRange('month', today)
  const monthMovement = periodMovement(data, monthRange.from, monthRange.to)
  const balances = debtTotals(data)
  const overdueDebts = data.debts.filter((debt) => debtStatus(debt) === 'overdue')
  const recentTransactions = [...data.transactions]
    .filter((transaction) => transaction.status !== 'reversed')
    .sort((a, b) => `${b.date}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date}${a.time ?? ''}${a.createdAt}`))
    .slice(0, 5)
  const upcomingReminders = data.reminders
    .filter((reminder) => !reminder.completed)
    .sort((a, b) => a.dateTime.localeCompare(b.dateTime))
    .slice(0, 4)
  const recentDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index)
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    const transactions = data.transactions.filter(
      (transaction) =>
        transaction.status !== 'reversed' &&
        transaction.date === iso &&
        transactionCurrency(data, transaction) === data.settings.defaultCurrency,
    )
    const income = transactions.filter(transactionInputs).reduce((sum, transaction) => sum + transaction.amount, 0)
    const expense = transactions.filter(transactionOutputs).reduce((sum, transaction) => sum + transaction.amount, 0)
    return { iso, day: new Intl.DateTimeFormat('ar-SA', { weekday: 'short' }).format(date), income, expense }
  })
  const chartMaximum = Math.max(1, ...recentDays.flatMap((day) => [day.income, day.expense]))
  const labels: Record<TransactionKind, string> = {
    income: 'إيراد', expense: 'مصروف', 'remittance-in': 'حوالة واردة', 'remittance-out': 'حوالة صادرة',
    'transfer-in': 'تحويل مستلم', 'transfer-out': 'تحويل مرسل', 'debt-out': 'إقراض', 'debt-in': 'اقتراض',
    'repayment-in': 'سداد وارد', 'repayment-out': 'سداد صادر', deposit: 'إيداع', withdrawal: 'سحب',
    note: 'ملاحظة مالية', other: 'عملية أخرى', fee: 'رسوم', correction: 'قيد تصحيحي',
  }
  const visibleAccounts = data.accounts.filter((account) => !account.hidden && !account.archived).sort((a, b) => a.order - b.order)
  const currencyBalances = balancesByCurrency(data)
  const defaultBalance = currencyBalances.find((item) => item.currency === data.settings.defaultCurrency) ?? {
    currency: data.settings.defaultCurrency,
    balance: currentBalance(data),
  }
  const otherCurrencyBalances = currencyBalances.filter((item) => item.currency !== defaultBalance.currency)

  return (
    <div className="page-content dashboard-page">
      <AccountsCarousel
        accounts={visibleAccounts}
        data={data}
        eyebrow={`${greeting}، ${data.profile.displayName.split(' ')[0]}`}
        title="الحسابات والمحافظ"
        secondaryActionLabel="إدارة الحسابات"
        onSecondaryAction={() => onNavigate('accounts')}
        onStatement={onOpenAccountStatement}
        onEdit={onEditAccount}
        onHide={onHideAccount}
        onReorder={onReorderAccounts}
        onSaveAccountColor={onSaveAccountColor}
        onAddCustomColor={onAddCustomColor}
        onRemoveCustomColor={onRemoveCustomColor}
        onTransferFromAccount={onTransferFromAccount}
        onQuickTransactionForAccount={onQuickTransactionForAccount}
      />

      <section className="stats-grid stats-grid-four" aria-label="المبالغ والملخص المالي">
        <StatCard
          label={`إجمالي الأرصدة · ${defaultBalance.currency}`}
          value={formatMoney(defaultBalance.balance, defaultBalance.currency, data.settings.numberFormat)}
          hint={otherCurrencyBalances.length ? `أرصدة أخرى: ${otherCurrencyBalances.map((item) => formatMoney(item.balance, item.currency, data.settings.numberFormat)).join(' · ')}` : 'الأرصدة مفصولة حسب العملة'}
          icon={<Wallet size={18} />}
        />
        <StatCard label={`إجمالي المدخلات · ${data.settings.defaultCurrency}`} value={formatMoney(monthMovement.input, data.settings.defaultCurrency, data.settings.numberFormat)} hint="خلال الشهر الحالي · دون التحويلات الداخلية" icon={<TrendingUp size={18} />} tone="blue" />
        <StatCard label={`إجمالي المخرجات · ${data.settings.defaultCurrency}`} value={formatMoney(monthMovement.output, data.settings.defaultCurrency, data.settings.numberFormat)} hint="خلال الشهر الحالي · دون التحويلات الداخلية" icon={<TrendingDown size={18} />} tone="amber" />
        <StatCard label={`صافي حركة الشهر · ${data.settings.defaultCurrency}`} value={formatMoney(monthMovement.net, data.settings.defaultCurrency, data.settings.numberFormat)} hint="المدخلات ناقص المخرجات" icon={<Scale size={18} />} tone={monthMovement.net < 0 ? 'red' : 'green'} />
      </section>

      <section className="quick-actions" aria-label="إجراءات سريعة">
        <div className="quick-actions-copy">
          <strong>اختصارات سريعة · نظرة واضحة على أموالك</strong>
          <span>تسجيل حركة، دين، فاتورة، شخص، أو استعلام فوري بالمساعد الذكي أوفلاين.</span>
        </div>
        <Button className="quick-action-entry" onClick={() => onQuickCreate('batch')}><Layers size={16} /> تسجيل متعدد وجرد</Button>
        <Button variant="secondary" onClick={() => onQuickCreate('transaction')}><PlusCircle size={16} /> تسجيل حركة</Button>
        <Button variant="outline" onClick={() => onNavigate('assistant')}><Bot size={16} /> المساعد الذكي</Button>
        <Button variant="outline" onClick={() => onQuickCreate('debt')}><CircleDollarSign size={16} /> تسجيل دين</Button>
        <Button variant="outline" onClick={() => onQuickCreate('person')}><UserPlus size={16} /> شخص جديد</Button>
        <Button variant="outline" onClick={() => onQuickCreate('invoice')}><FilePlus2 size={16} /> فاتورة / سند</Button>
        <Button variant="outline" onClick={() => onQuickCreate('transfer')}><ArrowLeftRight size={16} /> حوالة داخلية</Button>
      </section>

      <section className="dashboard-grid">
        <Panel className="cashflow-panel" title="حركة النقد" action={<button className="text-button" type="button" onClick={() => onNavigate('reports')}>عرض التقارير <ArrowLeft size={15} /></button>}>
          <div className="chart-legend"><span><i className="legend-dot legend-income" />مدخلات</span><span><i className="legend-dot legend-expense" />مخرجات</span><small>آخر 7 أيام</small></div>
          <div className="cashflow-chart" role="img" aria-label="مقارنة المدخلات والمخرجات خلال آخر سبعة أيام">
            {recentDays.map((day) => (
              <div className="chart-day" key={day.iso} title={`${day.iso}: ${formatMoney(day.income, data.settings.defaultCurrency, data.settings.numberFormat)} مدخلات، ${formatMoney(day.expense, data.settings.defaultCurrency, data.settings.numberFormat)} مخرجات`}>
                <div className="chart-bars">
                  <span className="chart-bar chart-bar-income" style={{ height: `${Math.max(3, (day.income / chartMaximum) * 100)}%` }} />
                  <span className="chart-bar chart-bar-expense" style={{ height: `${Math.max(3, (day.expense / chartMaximum) * 100)}%` }} />
                </div>
                <span className="chart-day-label">{day.day}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="debt-overview-panel" title="ملخص الديون" action={<button className="text-button" type="button" onClick={() => onNavigate('debts')}>التفاصيل <ArrowLeft size={15} /></button>}>
          <button className="debt-summary-row" type="button" onClick={() => onNavigate('debts')}>
            <span className="summary-icon summary-icon-green"><ArrowDownLeft size={17} /></span>
            <span className="summary-label"><strong>مستحق لي</strong><small>{data.debts.filter((debt) => debt.direction === 'receivable' && remainingDebt(debt) > 0).length} ديون نشطة</small></span>
            <strong className="summary-amount">{formatMoney(balances.receivable, data.settings.defaultCurrency, data.settings.numberFormat)}</strong>
          </button>
          <button className="debt-summary-row" type="button" onClick={() => onNavigate('debts')}>
            <span className="summary-icon summary-icon-amber"><ArrowUpRight size={17} /></span>
            <span className="summary-label"><strong>مستحق عليّ</strong><small>{data.debts.filter((debt) => debt.direction === 'payable' && remainingDebt(debt) > 0).length} ديون نشطة</small></span>
            <strong className="summary-amount">{formatMoney(balances.payable, data.settings.defaultCurrency, data.settings.numberFormat)}</strong>
          </button>
          <div className="debt-summary-footer"><span>المبالغ المتأخرة</span><strong className={overdueDebts.length ? 'text-danger' : ''}>{overdueDebts.length} دين</strong></div>
        </Panel>
      </section>

      <section className="dashboard-grid dashboard-grid-lower">
        <Panel className="recent-panel" title="أحدث الحركات" action={<button className="text-button" type="button" onClick={() => onNavigate('transactions')}>كل الحركات <ArrowLeft size={15} /></button>}>
          {recentTransactions.length === 0 ? (
            <EmptyState title="لا توجد حركات بعد" description="أضف أول إيراد أو مصروف لتبدأ متابعة حسابك." action={<Button variant="outline" onClick={() => onQuickCreate('transaction')}><PlusCircle size={16} /> إضافة حركة</Button>} />
          ) : (
            <div className="transaction-list">
              {recentTransactions.map((transaction) => {
                const delta = transactionDelta(transaction.kind, transaction.amount, transaction.direction)
                const incoming = delta > 0
                return <div className="transaction-row" key={transaction.id}>
                  <span className={`transaction-direction ${incoming ? 'direction-in' : 'direction-out'}`}>{incoming ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span>
                  <span className="transaction-copy"><strong>{transaction.description || transaction.category || labels[transaction.kind]}</strong><small>{transaction.personName || labels[transaction.kind]} · {formatDate(`${transaction.date}T${transaction.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</small></span>
                  <span className={`transaction-amount ${incoming ? 'amount-in' : delta < 0 ? 'amount-out' : ''}`}>{incoming ? '+' : delta < 0 ? '−' : ''}{formatMoney(transaction.amount, transaction.currency ?? data.settings.defaultCurrency, data.settings.numberFormat)}</span>
                </div>
              })}
            </div>
          )}
        </Panel>

        <Panel className="schedule-panel" title="المواعيد والتنبيهات" action={<button className="text-button" type="button" onClick={() => onNavigate('reminders')}>عرض الكل <ArrowLeft size={15} /></button>}>
          {overdueDebts.length > 0 && <button className="schedule-alert" type="button" onClick={() => onNavigate('debts')}>
            <span className="schedule-alert-icon"><CalendarClock size={17} /></span>
            <span><strong>{overdueDebts.length} ديون متأخرة</strong><small>راجع مواعيد الاستحقاق</small></span>
            <ArrowLeft size={15} />
          </button>}
          {upcomingReminders.length === 0 && overdueDebts.length === 0 ? (
            <EmptyState title="لا توجد مواعيد قريبة" description="أضف تذكيراً لتبقى مستعداً لمواعيدك القادمة." action={<Button variant="outline" onClick={() => onNavigate('reminders')}><PlusCircle size={16} /> إضافة تذكير</Button>} />
          ) : upcomingReminders.map((reminder) => (
            <button className="reminder-row" type="button" key={reminder.id} onClick={() => onNavigate('reminders')}>
              <span className="reminder-date"><strong>{new Intl.DateTimeFormat(data.settings.numberFormat === 'latin' ? 'ar-SA-u-nu-latn' : 'ar-SA', { day: 'numeric' }).format(new Date(reminder.dateTime))}</strong><small>{new Intl.DateTimeFormat(data.settings.numberFormat === 'latin' ? 'ar-SA-u-nu-latn' : 'ar-SA', { month: 'short' }).format(new Date(reminder.dateTime))}</small></span>
              <span className="reminder-copy"><strong>{reminder.title}</strong><small>{formatDate(reminder.dateTime, { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }, data.settings.dateFormat)}</small></span>
              <StatusBadge tone={new Date(reminder.dateTime).getTime() < Date.now() ? 'warning' : 'info'}>{new Date(reminder.dateTime).getTime() < Date.now() ? 'اليوم' : 'قادم'}</StatusBadge>
            </button>
          ))}
        </Panel>
      </section>
    </div>
  )
}
