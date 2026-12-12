'use client'

import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Download, Printer, Scale, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import type { Transaction, VaultData } from '@/lib/sind/types'
import {
  accountBalance, accountCurrencies, accountCurrency, accountOpeningBalance,
  currentBalance, debtStatus, debtTotals, formatDate, formatMoney, getDateRange,
  localIsoDate, periodMovement, remainingDebt, transactionCurrency,
  transactionInputs, transactionOutputs,
} from '@/lib/sind/calculations'
import { exportExcel, localToday, printDocument } from '@/lib/sind/browser'
import { Button, EmptyState, PageHeading, Panel, StatCard, StatusBadge } from '../ui'

export function ReportsPage({ data }: { data: VaultData }) {
  const [period, setPeriod] = useState<'day' | 'month' | 'year'>('month')
  const [selectedDate, setSelectedDate] = useState(localToday())
  const [selectedCurrency, setSelectedCurrency] = useState(data.settings.defaultCurrency)
  const date = new Date(`${selectedDate}T12:00:00`)
  const { from, to } = getDateRange(period, date)
  const availableCurrencies = Array.from(new Set([
    data.settings.defaultCurrency,
    ...data.accounts.flatMap(accountCurrencies),
    ...data.transactions.map((transaction) => transactionCurrency(data, transaction)),
    ...data.debts.map((debt) => debt.currency ?? accountCurrency(data, debt.accountId)),
  ]))
  const currency = availableCurrencies.includes(selectedCurrency) ? selectedCurrency : data.settings.defaultCurrency
  const openingBalance = data.accounts.filter((account) => accountCurrencies(account).includes(currency)).reduce((sum, account) => sum + accountOpeningBalance(account, currency), 0)
  const movement = periodMovement(data, from, to, { currency })
  const monthRange = getDateRange('month', date)
  const yearRange = getDateRange('year', date)
  const monthComparison = periodMovement(data, monthRange.from, monthRange.to, { currency })
  const yearComparison = periodMovement(data, yearRange.from, yearRange.to, { currency })
  const debtBalance = debtTotals(data, currency)
  const overdueDebts = data.debts.filter((debt) => !debt.reversed && (debt.currency ?? accountCurrency(data, debt.accountId)) === currency && debtStatus(debt) === 'overdue')
  const overdueTotal = overdueDebts.reduce((sum, debt) => sum + remainingDebt(debt), 0)
  const transactions = movement.transactions

  const accountBalances = useMemo(
    () => data.accounts
      .filter((account) => !account.archived && accountCurrencies(account).includes(currency))
      .sort((a, b) => a.order - b.order)
      .map((account) => ({ account, balance: accountBalance(data, account, currency) })),
    [data, currency],
  )

  const series = useMemo(() => {
    let dates: Date[]
    if (period === 'day') {
      dates = Array.from({ length: 7 }, (_, index) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - 6 + index))
    } else if (period === 'year') {
      dates = Array.from({ length: 12 }, (_, index) => new Date(date.getFullYear(), index, 1))
    } else {
      const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
      dates = Array.from({ length: daysInMonth }, (_, index) => new Date(date.getFullYear(), date.getMonth(), index + 1))
    }
    return dates.map((item) => {
      const key = localIsoDate(item)
      const value = transactionsForDateRange(data.transactions, key, period === 'year' ? `${item.getFullYear()}-${String(item.getMonth() + 1).padStart(2, '0')}` : key, period)
        .filter((transaction) => transaction.status !== 'reversed' && transactionCurrency(data, transaction) === currency)
      const incoming = value.filter(transactionInputs).reduce((sum, transaction) => sum + transaction.amount, 0)
      const outgoing = value.filter(transactionOutputs).reduce((sum, transaction) => sum + transaction.amount, 0)
      return {
        key,
        label: period === 'year'
          ? new Intl.DateTimeFormat(data.settings.numberFormat === 'latin' ? 'ar-SA-u-nu-latn' : 'ar-SA', { month: 'short' }).format(item)
          : period === 'day'
            ? new Intl.DateTimeFormat(data.settings.numberFormat === 'latin' ? 'ar-SA-u-nu-latn' : 'ar-SA', { weekday: 'short' }).format(item)
            : new Intl.DateTimeFormat(data.settings.numberFormat === 'latin' ? 'ar-SA-u-nu-latn' : 'ar-SA', { day: 'numeric' }).format(item),
        incoming,
        outgoing,
      }
    })
  }, [data, data.transactions, date, period, transactions, currency])

  const maximum = Math.max(1, ...series.flatMap((item) => [item.incoming, item.outgoing]))

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { incoming: number; outgoing: number; count: number }>()
    transactions.forEach((transaction) => {
      const key = transaction.category || 'غير مصنف'
      const current = map.get(key) ?? { incoming: 0, outgoing: 0, count: 0 }
      if (transactionInputs(transaction)) current.incoming += transaction.amount
      else if (transactionOutputs(transaction)) current.outgoing += transaction.amount
      else return
      current.count += 1
      map.set(key, current)
    })
    return [...map.entries()].map(([category, values]) => ({ category, ...values, net: values.incoming - values.outgoing })).sort((a, b) => (b.incoming + b.outgoing) - (a.incoming + a.outgoing))
  }, [transactions])

  function exportReport() {
    const rows = transactions.map((transaction) => ({
      'المرجع': transaction.reference ?? transaction.id.slice(0, 8),
      'التاريخ': transaction.date,
      'النوع': transaction.kind,
      'التصنيف': transaction.category,
      'الوصف': transaction.description,
      'الشخص': transaction.personName ?? '',
      'المبلغ': transaction.amount,
      'العملة': transaction.currency ?? currency,
      'الاتجاه': transactionInputs(transaction) ? 'داخل' : transactionOutputs(transaction) ? 'خارج' : transaction.kind === 'transfer-in' || transaction.kind === 'transfer-out' ? 'تحويل داخلي' : 'بدون أثر نقدي',
    }))
    exportExcel(`sind-report-${period}-${selectedDate}`, 'الحركات', rows)
  }

  return (
    <div className="page-content">
      <PageHeading
        eyebrow="صورة مالية أدق"
        title="التقارير والتحليل"
        description="استعرض النتائج اليومية والشهرية والسنوية، وقارن الأداء المالي وتوزيع الحسابات مع إمكانية التصدير والطباعة."
        action={
          <div className="heading-actions">
            <Button variant="outline" onClick={printDocument}><Printer size={16} /> طباعة / PDF</Button>
            <Button onClick={exportReport} disabled={!transactions.length}><Download size={16} /> تصدير Excel</Button>
          </div>
        }
      />

      <Panel className="report-controls">
        <div className="report-period-tabs" role="group" aria-label="فترة التقرير">
          {([['day', 'يومي'], ['month', 'شهري'], ['year', 'سنوي']] as const).map(([value, label]) => (
            <button key={value} className={period === value ? 'report-period-active' : ''} type="button" onClick={() => setPeriod(value)}>{label}</button>
          ))}
        </div>
        <label className="report-date-field">
          <span>{period === 'day' ? 'اختر اليوم' : period === 'month' ? 'اختر تاريخاً من الشهر' : 'اختر السنة'}</span>
          <input
            type={period === 'month' ? 'month' : period === 'year' ? 'number' : 'date'}
            value={period === 'month' ? selectedDate.slice(0, 7) : period === 'year' ? selectedDate.slice(0, 4) : selectedDate}
            min={period === 'year' ? '2000' : undefined}
            max={period === 'year' ? '2100' : undefined}
            onChange={(event) => {
              const value = event.target.value.trim()
              if (!value) return
              if (period === 'year') {
                if (!/^\d{4}$/.test(value)) return
                setSelectedDate(`${value}-01-01`)
                return
              }
              setSelectedDate(period === 'month' ? `${value}-01` : value)
            }}
          />
        </label>
        <label className="report-currency-field">
          <span>العملة</span>
          <select className="form-input" value={currency} onChange={(event) => setSelectedCurrency(event.target.value)}>
            {availableCurrencies.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <span className="report-range">{formatDate(from, undefined, data.settings.dateFormat)} — {formatDate(to, undefined, data.settings.dateFormat)}</span>
      </Panel>

      <section className="stats-grid stats-grid-four">
        <StatCard label={`الرصيد الحالي · ${currency}`} value={formatMoney(currentBalance(data, currency), currency, data.settings.numberFormat)} hint={`يشمل الرصيد الافتتاحي ${formatMoney(openingBalance, currency, data.settings.numberFormat)}`} icon={<Wallet size={18} />} />
        <StatCard label="المدخلات" value={formatMoney(movement.input, currency, data.settings.numberFormat)} hint={`${transactions.length} حركة ضمن الفترة`} icon={<TrendingUp size={18} />} tone="blue" />
        <StatCard label="المخرجات" value={formatMoney(movement.output, currency, data.settings.numberFormat)} hint="يشمل المصروفات وسداد الديون" icon={<TrendingDown size={18} />} tone="amber" />
        <StatCard label="صافي الفترة" value={formatMoney(movement.net, currency, data.settings.numberFormat)} hint="المدخلات ناقص المخرجات" icon={<Scale size={18} />} tone={movement.net < 0 ? 'red' : 'green'} />
      </section>

      <section className="dashboard-grid">
        <Panel title={period === 'year' ? 'الحركة الشهرية' : period === 'month' ? 'الحركة اليومية' : 'الحركة اليومية · آخر 7 أيام'} className="report-chart-panel">
          <div className="chart-legend"><span><i className="legend-dot legend-income" />مدخلات</span><span><i className="legend-dot legend-expense" />مخرجات</span></div>
          <div className={`report-chart ${period === 'month' ? 'report-chart-dense' : ''}`} role="img" aria-label="مخطط مقارنة المدخلات والمخرجات">
            <div className="chart-grid-lines"><span /><span /><span /><span /></div>
            {series.map((item) => (
              <div className="report-chart-column" key={item.key} title={`${item.label}: ${formatMoney(item.incoming, currency, data.settings.numberFormat)} / ${formatMoney(item.outgoing, currency, data.settings.numberFormat)}`}>
                <div className="report-bars">
                  <span className="chart-bar chart-bar-income" style={{ height: `${Math.max(2, item.incoming / maximum * 100)}%` }} />
                  <span className="chart-bar chart-bar-expense" style={{ height: `${Math.max(2, item.outgoing / maximum * 100)}%` }} />
                </div>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="الأرصدة المستحقة" className="report-debts-panel">
          <div className="report-debt-line"><span><ArrowDownLeft size={16} />مستحق لي</span><strong>{formatMoney(debtBalance.receivable, currency, data.settings.numberFormat)}</strong></div>
          <div className="report-debt-line"><span><ArrowUpRight size={16} />مستحق عليّ</span><strong>{formatMoney(debtBalance.payable, currency, data.settings.numberFormat)}</strong></div>
          <div className="report-debt-line"><span>ديون متأخرة ({overdueDebts.length})</span><strong className={overdueTotal > 0 ? 'text-danger' : ''}>{formatMoney(overdueTotal, currency, data.settings.numberFormat)}</strong></div>
          <div className="report-debt-balance"><span>صافي الديون</span><strong>{formatMoney(debtBalance.receivable - debtBalance.payable, currency, data.settings.numberFormat)}</strong><small>هذه الأرصدة مستقلة عن حركة النقد حتى يتم السداد.</small></div>
        </Panel>
      </section>

      <section className="dashboard-grid">
        <Panel title="مقارنة الأداء (شهري مقابل سنوي)" className="report-debts-panel">
          <div className="report-debt-line"><span>مدخلات الشهر الحالي</span><strong className="text-green">+{formatMoney(monthComparison.input, currency, data.settings.numberFormat)}</strong></div>
          <div className="report-debt-line"><span>مخرجات الشهر الحالي</span><strong className="text-amber">−{formatMoney(monthComparison.output, currency, data.settings.numberFormat)}</strong></div>
          <div className="report-debt-line"><span>صافي الشهر</span><strong className={monthComparison.net < 0 ? 'text-danger' : 'text-green'}>{formatMoney(monthComparison.net, currency, data.settings.numberFormat)}</strong></div>
          <div className="report-debt-balance">
            <span>ملخص السنة ({selectedDate.slice(0, 4)})</span>
            <strong>{formatMoney(yearComparison.net, currency, data.settings.numberFormat)}</strong>
            <small>مدخلات السنة {formatMoney(yearComparison.input, currency, data.settings.numberFormat)} · مخرجات السنة {formatMoney(yearComparison.output, currency, data.settings.numberFormat)}</small>
          </div>
        </Panel>

        <Panel title={`توزيع الأرصدة حسب الحسابات · ${currency}`} className="category-report-panel">
          {accountBalances.length === 0 ? (
            <EmptyState title="لا توجد حسابات بهذه العملة" description="أضف العملة إلى أحد الحسابات أو غيّر عملة التقرير." />
          ) : (
            <div className="category-report-list">
              {accountBalances.map(({ account, balance }) => (
                <div className="category-report-row" key={account.id}>
                  <span className="category-mark" style={{ background: account.color, color: '#fff' }}>{account.name.slice(0, 1)}</span>
                  <span className="category-label">
                    <strong>{account.name}</strong>
                    <small>{account.type === 'bank' ? 'حساب بنكي' : account.type === 'wallet' ? 'محفظة إلكترونية' : account.type === 'box' ? 'صندوق' : 'حساب نقدي'}</small>
                  </span>
                  <strong className={balance < 0 ? 'text-danger' : 'text-green'}>{formatMoney(balance, currency, data.settings.numberFormat)}</strong>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </section>

      <section className="dashboard-grid">
        <Panel title="التوزيع حسب التصنيف" className="category-report-panel">
          {categoryTotals.length === 0 ? (
            <EmptyState title="لا توجد بيانات لهذه الفترة" description="أضف حركات مالية أو اختر فترة أخرى." />
          ) : (
            <div className="category-report-list">
              {categoryTotals.map((item) => (
                <div className="category-report-row" key={item.category}>
                  <span className="category-mark">{item.category.slice(0, 1)}</span>
                  <span className="category-label"><strong>{item.category}</strong><small>{item.count} حركات</small></span>
                  <span className="category-amounts"><strong className="text-green">+{formatMoney(item.incoming, currency, data.settings.numberFormat)}</strong><strong className="text-amber">−{formatMoney(item.outgoing, currency, data.settings.numberFormat)}</strong></span>
                  <strong className={item.net >= 0 ? 'text-green' : 'text-danger'}>{formatMoney(item.net, currency, data.settings.numberFormat)}</strong>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="تفاصيل الحركات" className="report-transactions-panel">
          {transactions.length === 0 ? (
            <EmptyState title="لا توجد حركات مسجلة" description="لا توجد بيانات ضمن الفترة المختارة." />
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>التاريخ</th><th>البيان</th><th>التصنيف</th><th>المبلغ</th><th>الاتجاه</th></tr></thead>
                <tbody>
                  {transactions.slice().sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`)).map((transaction) => (
                    <tr key={transaction.id}>
                      <td>{formatDate(transaction.date, undefined, data.settings.dateFormat)}</td>
                      <td>{transaction.description || transaction.personName || transaction.category}</td>
                      <td>{transaction.category}</td>
                      <td>{formatMoney(transaction.amount, transaction.currency ?? currency, data.settings.numberFormat)}</td>
                      <td>
                        <StatusBadge tone={transactionInputs(transaction) ? 'success' : transactionOutputs(transaction) ? 'warning' : 'neutral'}>
                          {transactionInputs(transaction) ? 'داخل' : transactionOutputs(transaction) ? 'خارج' : transaction.kind === 'transfer-in' || transaction.kind === 'transfer-out' ? 'تحويل داخلي' : 'بدون أثر نقدي'}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </section>
    </div>
  )
}

function transactionsForDateRange(transactions: Transaction[], from: string, to: string, period: 'day' | 'month' | 'year') {
  if (period === 'year') return transactions.filter((transaction) => transaction.date.slice(0, 7) === to)
  return transactions.filter((transaction) => transaction.date === from)
}
