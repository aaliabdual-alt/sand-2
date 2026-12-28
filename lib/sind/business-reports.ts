import { getInventoryValuation } from './business-inventory'
import { getAllPartiesTotals, getPartyBalance } from './business-parties'
import { getSalesSummary } from './business-sales'
import type { BusinessVaultData } from './business-types'
import { getCashMovementSummary } from './business-vouchers'

function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export interface BusinessProfitLossReport {
  grossSales: number
  salesReturns: number
  netSales: number
  cogs: number
  grossProfit: number
  otherIncome: number
  operatingExpenses: number
  netProfit: number
  salesCount: number
  returnsCount: number
}

export interface BusinessPurchaseSummary {
  purchaseCount: number
  returnCount: number
  grossPurchases: number
  returnsTotal: number
  netPurchases: number
  paidCash: number
  creditRemaining: number
}

export interface TopSellingItemRow {
  itemId: string
  itemName: string
  qtySold: number
  revenue: number
  profit: number
}

export function getProfitAndLossReport(
  data: BusinessVaultData,
  dateFrom?: string,
  dateTo?: string,
): BusinessProfitLossReport {
  const sales = getSalesSummary(data, dateFrom, dateTo)
  const inRange = (date: string) => (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo)

  let otherIncome = 0
  let operatingExpenses = 0
  for (const mv of data.cashMovements) {
    if (!inRange(mv.date)) continue
    if (mv.voucherKind === 'income') otherIncome = roundMoney(otherIncome + mv.amount)
    else if (mv.voucherKind === 'expense') operatingExpenses = roundMoney(operatingExpenses + mv.amount)
  }

  const netProfit = roundMoney(sales.netProfit + otherIncome - operatingExpenses)
  return {
    grossSales: sales.grossSales,
    salesReturns: sales.returnsTotal,
    netSales: sales.netSales,
    cogs: sales.netCogs,
    grossProfit: sales.netProfit,
    otherIncome,
    operatingExpenses,
    netProfit,
    salesCount: sales.salesCount,
    returnsCount: sales.returnsCount,
  }
}

export function getPurchaseSummary(
  data: BusinessVaultData,
  dateFrom?: string,
  dateTo?: string,
): BusinessPurchaseSummary {
  const inRange = (date: string) => (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo)
  const purchases = data.invoices.filter((i) => i.kind === 'purchase' && inRange(i.date))
  const returns = data.invoices.filter((i) => i.kind === 'purchase_return' && inRange(i.date))

  const grossPurchases = roundMoney(purchases.reduce((s, i) => s + i.total, 0))
  const returnsTotal = roundMoney(returns.reduce((s, i) => s + i.total, 0))
  const paidCash = roundMoney(
    purchases.reduce((s, i) => s + i.paidAmount, 0) - returns.reduce((s, i) => s + i.paidAmount, 0),
  )
  const creditRemaining = roundMoney(
    Math.max(0, purchases.reduce((s, i) => s + i.remainingAmount, 0) - returns.reduce((s, i) => s + i.remainingAmount, 0)),
  )

  return {
    purchaseCount: purchases.length,
    returnCount: returns.length,
    grossPurchases,
    returnsTotal,
    netPurchases: roundMoney(grossPurchases - returnsTotal),
    paidCash,
    creditRemaining,
  }
}

export function getTopSellingItems(
  data: BusinessVaultData,
  dateFrom?: string,
  dateTo?: string,
  limit = 6,
): TopSellingItemRow[] {
  const inRange = (date: string) => (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo)
  const map = new Map<string, TopSellingItemRow>()

  for (const inv of data.invoices) {
    if (!inRange(inv.date)) continue
    if (inv.kind !== 'sale' && inv.kind !== 'sale_return') continue
    const sign = inv.kind === 'sale' ? 1 : -1
    for (const line of inv.lines) {
      const existing = map.get(line.itemId) ?? {
        itemId: line.itemId,
        itemName: line.itemName,
        qtySold: 0,
        revenue: 0,
        profit: 0,
      }
      const lineCost = line.qty * (line.unitCost || 0)
      existing.qtySold = Math.round((existing.qtySold + sign * line.qty) * 1000) / 1000
      existing.revenue = roundMoney(existing.revenue + sign * line.lineTotal)
      existing.profit = roundMoney(existing.profit + sign * (line.lineTotal - lineCost))
      map.set(line.itemId, existing)
    }
  }

  return Array.from(map.values())
    .filter((r) => r.qtySold > 0 || r.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit)
}

export function getExecutiveBusinessSnapshot(data: BusinessVaultData, dateFrom?: string, dateTo?: string) {
  const pnl = getProfitAndLossReport(data, dateFrom, dateTo)
  const purchases = getPurchaseSummary(data, dateFrom, dateTo)
  const cashflow = getCashMovementSummary(data, { dateFrom, dateTo })
  const inventory = getInventoryValuation(data)
  const parties = getAllPartiesTotals(data)
  const topParties = data.parties
    .filter((p) => !p.archived)
    .map((p) => ({ party: p, balance: getPartyBalance(data, p.id).netBalance }))
    .filter((r) => r.balance !== 0)
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
    .slice(0, 6)

  return { pnl, purchases, cashflow, inventory, parties, topParties }
}
