import { accountCurrencies, accountCurrency, invoiceTotals, roundMoney } from './calculations'
import type { VaultData } from './types'

export interface IntegrityFinding {
  id: string
  severity: 'ok' | 'warning' | 'error'
  title: string
  detail: string
}

export interface IntegrityReport {
  checkedAt: string
  healthy: boolean
  findings: IntegrityFinding[]
  summary: {
    accounts: number
    people: number
    debts: number
    transactions: number
    invoices: number
    issuesCount: number
  }
}

export function runIntegrityAudit(data: VaultData): IntegrityReport {
  const findings: IntegrityFinding[] = []
  const accountIds = new Set(data.accounts.map((account) => account.id))
  const personIds = new Set(data.people.map((person) => person.id))
  const transactionById = new Map(data.transactions.map((transaction) => [transaction.id, transaction]))

  // 1. Check active accounts
  const activeAccounts = data.accounts.filter((account) => !account.archived)
  if (activeAccounts.length === 0) {
    findings.push({
      id: 'no-active-account',
      severity: 'error',
      title: 'لا يوجد حساب مالي نشط',
      detail: 'يجب وجود حساب نشط واحد على الأقل لتسجيل الحركات والديون.',
    })
  }

  // 2. Check debt payment linkage and totals
  for (const debt of data.debts) {
    if (debt.accountId && !accountIds.has(debt.accountId)) {
      findings.push({
        id: `debt-missing-account-${debt.id}`,
        severity: 'warning',
        title: `دين مرتبط بحساب غير موجود (${debt.personName})`,
        detail: 'سيتم ربط الدين بالحساب الافتراضي عند الإصلاح التلقائي.',
      })
    }
    if (debt.personId && !personIds.has(debt.personId)) {
      findings.push({
        id: `debt-missing-person-${debt.id}`,
        severity: 'warning',
        title: `دين يشير إلى معرّف شخص محذوف (${debt.personName})`,
        detail: 'السجل المالي محفوظ، ولكن معرّف الشخص غير موجود في قائمة الأشخاص.',
      })
    }
    const activePaid = roundMoney(debt.payments.filter((p) => !p.reversed).reduce((sum, p) => sum + p.amount, 0))
    if (activePaid > roundMoney(debt.originalAmount) + 0.01) {
      findings.push({
        id: `debt-overpaid-${debt.id}`,
        severity: 'error',
        title: `تجاوز السداد لأصل الدين (${debt.personName})`,
        detail: `إجمالي السدادات (${activePaid}) يتجاوز أصل الدين (${debt.originalAmount}).`,
      })
    }
    for (const payment of debt.payments) {
      if (!transactionById.has(payment.transactionId)) {
        findings.push({
          id: `payment-missing-tx-${payment.id}`,
          severity: 'warning',
          title: `سداد دين غير مرتبط بقيد نقدي (${debt.personName})`,
          detail: `الدفعة بتاريخ ${payment.date} لا تملك قيد حركة مالية مقابل.`,
        })
      }
    }
  }

  // 3. Check internal transfer balance
  const transferGroups = new Map<string, { outCount: number; inCount: number }>()
  for (const tx of data.transactions) {
    if (!tx.transferId) continue
    const group = transferGroups.get(tx.transferId) ?? { outCount: 0, inCount: 0 }
    if (tx.kind === 'transfer-out') group.outCount += 1
    if (tx.kind === 'transfer-in') group.inCount += 1
    transferGroups.set(tx.transferId, group)
  }
  for (const [transferId, group] of transferGroups.entries()) {
    if (group.outCount !== 1 || group.inCount !== 1) {
      findings.push({
        id: `unbalanced-transfer-${transferId}`,
        severity: 'error',
        title: 'حوالة داخلية غير متوازنة',
        detail: `الحوالة ${transferId.slice(0, 8)} تحتوي على ${group.outCount} قيد خصم و${group.inCount} قيد إضافة.`,
      })
    }
  }

  // 4. Check paid invoices have matching transaction
  for (const invoice of data.invoices) {
    if (invoice.status === 'paid') {
      const hasTx = data.transactions.some((tx) => tx.invoiceId === invoice.id && tx.status !== 'reversed')
      if (!hasTx && invoiceTotals(invoice).total > 0) {
        findings.push({
          id: `paid-invoice-missing-tx-${invoice.id}`,
          severity: 'warning',
          title: `فاتورة مدفوعة دون قيد تحصيل (${invoice.number})`,
          detail: 'تم وضع الفاتورة كمدفوعة ولكن لم يُعثر على قيد التحصيل المرتبط بها.',
        })
      }
    }
    if (invoice.accountId && !accountIds.has(invoice.accountId)) {
      findings.push({
        id: `invoice-missing-account-${invoice.id}`,
        severity: 'warning',
        title: `فاتورة مرتبطة بحساب مفقود (${invoice.number})`,
        detail: 'يمكن ربطها بالحساب الرئيسي عبر الإصلاح التلقائي.',
      })
    }
  }

  // 5. Check transactions currencies exist on their accounts
  for (const tx of data.transactions) {
    const account = data.accounts.find((a) => a.id === tx.accountId)
    if (!account) {
      findings.push({
        id: `tx-missing-account-${tx.id}`,
        severity: 'warning',
        title: `حركة مالية بحساب غير معروف (${tx.description || tx.category || tx.id.slice(0, 6)})`,
        detail: 'يوصى بإعادة ربطها بالحساب الافتراضي.',
      })
    } else if (tx.currency && !accountCurrencies(account).includes(tx.currency)) {
      findings.push({
        id: `tx-currency-mismatch-${tx.id}`,
        severity: 'warning',
        title: `عملة حركة غير مضافة في الحساب (${account.name})`,
        detail: `العملة ${tx.currency} غير مدرجة ضمن عملات الحساب.`,
      })
    }
  }

  if (findings.length === 0) {
    findings.push({
      id: 'all-healthy',
      severity: 'ok',
      title: 'جميع الأرصدة والقيود سليمة ومتطابقة',
      detail: `تم فحص ${data.accounts.length} حساب، و${data.debts.length} دين، و${data.transactions.length} حركة مالية، و${data.invoices.length} فاتورة دون أي تعارض.`,
    })
  }

  const issuesCount = findings.filter((item) => item.severity !== 'ok').length
  return {
    checkedAt: new Date().toISOString(),
    healthy: issuesCount === 0,
    findings,
    summary: {
      accounts: data.accounts.length,
      people: data.people.length,
      debts: data.debts.length,
      transactions: data.transactions.length,
      invoices: data.invoices.length,
      issuesCount,
    },
  }
}

export function repairIntegrityIssues(draft: VaultData): number {
  let fixed = 0
  if (draft.accounts.length > 0 && draft.accounts.every((a) => a.archived)) {
    draft.accounts[0].archived = false
    fixed += 1
  }
  const fallback = draft.accounts.find((a) => !a.archived) ?? draft.accounts[0]
  if (!fallback) return fixed

  for (const tx of draft.transactions) {
    if (!tx.accountId || !draft.accounts.some((a) => a.id === tx.accountId)) {
      tx.accountId = fallback.id
      tx.currency = tx.currency || fallback.currency
      fixed += 1
    }
    const acc = draft.accounts.find((a) => a.id === tx.accountId)
    if (acc && tx.currency && !accountCurrencies(acc).includes(tx.currency)) {
      acc.currencies = [...accountCurrencies(acc), tx.currency]
      acc.openingBalances = { ...(acc.openingBalances ?? {}), [tx.currency]: acc.openingBalances?.[tx.currency] ?? 0 }
      fixed += 1
    }
  }

  for (const debt of draft.debts) {
    if (!debt.accountId || !draft.accounts.some((a) => a.id === debt.accountId)) {
      debt.accountId = fallback.id
      debt.currency = debt.currency || accountCurrency(draft, fallback.id)
      fixed += 1
    }
  }

  for (const invoice of draft.invoices) {
    if (!invoice.accountId || !draft.accounts.some((a) => a.id === invoice.accountId)) {
      invoice.accountId = fallback.id
      invoice.currency = invoice.currency || accountCurrency(draft, fallback.id)
      fixed += 1
    }
  }

  return fixed
}
