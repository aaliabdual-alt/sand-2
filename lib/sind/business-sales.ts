import { applyStockMovement, getItemAvailableQty, getStockBalanceRecord } from './business-inventory'
import {
  createBusinessActivity,
  type BusinessCashMovement,
  type BusinessPaymentMethod,
  type BusinessPriceTierId,
  type BusinessSaleInvoice,
  type BusinessSaleLine,
  type BusinessVaultData,
} from './business-types'

function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function roundQty(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

function genId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function isoToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function localTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export const PAYMENT_METHOD_LABELS: Record<BusinessPaymentMethod, string> = {
  cash: 'نقدي',
  credit: 'آجل (على الحساب)',
  mixed: 'دفعة جزئية + آجل',
}

export interface SaleTotalsResult {
  subtotal: number
  discount: number
  taxableAmount: number
  taxAmount: number
  total: number
  cogsTotal: number
  grossProfit: number
}

export function calculateSaleTotals(params: {
  lines: { qty: number; unitPrice: number; unitCost?: number; discount?: number }[]
  discount?: number
  taxEnabled: boolean
  taxRate: number
  taxInclusive: boolean
}): SaleTotalsResult {
  let subtotal = 0
  let cogsTotal = 0
  for (const line of params.lines) {
    const qty = Math.max(0, roundQty(line.qty))
    const unitPrice = Math.max(0, roundMoney(line.unitPrice))
    const lineDiscount = Math.max(0, roundMoney(line.discount ?? 0))
    const lineNet = Math.max(0, roundMoney(qty * unitPrice - lineDiscount))
    subtotal = roundMoney(subtotal + lineNet)
    cogsTotal = roundMoney(cogsTotal + qty * Math.max(0, roundMoney(line.unitCost ?? 0)))
  }

  const discount = Math.min(subtotal, Math.max(0, roundMoney(params.discount ?? 0)))
  const netAfterDiscount = Math.max(0, roundMoney(subtotal - discount))
  const rate = params.taxEnabled ? Math.max(0, Math.min(100, Number(params.taxRate) || 0)) : 0

  let taxAmount = 0
  let total = netAfterDiscount
  let revenueExTax = netAfterDiscount

  if (rate > 0) {
    if (params.taxInclusive) {
      revenueExTax = roundMoney(netAfterDiscount / (1 + rate / 100))
      taxAmount = roundMoney(netAfterDiscount - revenueExTax)
      total = netAfterDiscount
    } else {
      taxAmount = roundMoney(netAfterDiscount * (rate / 100))
      total = roundMoney(netAfterDiscount + taxAmount)
    }
  }

  const grossProfit = roundMoney(revenueExTax - cogsTotal)

  return {
    subtotal,
    discount,
    taxableAmount: revenueExTax,
    taxAmount,
    total,
    cogsTotal,
    grossProfit,
  }
}

export function getCashboxLiveBalance(data: BusinessVaultData, cashboxId: string, currency?: string): number {
  const box = data.cashboxes.find((c) => c.id === cashboxId)
  if (!box) return 0
  const curr = currency || box.currency || data.settings.baseCurrency
  const opening = Number(box.openingBalances?.[curr] ?? 0)
  const delta = data.cashMovements
    .filter((m) => m.cashboxId === cashboxId && m.currency === curr)
    .reduce((sum, m) => sum + (m.direction === 'in' ? m.amount : -m.amount), 0)
  return roundMoney(opening + delta)
}

export interface CreateSaleInput {
  warehouseId: string
  cashboxId?: string
  partyId?: string
  allowCreditOverride?: boolean
  customerName?: string
  customerPhone?: string
  priceTierId: BusinessPriceTierId
  paymentMethod: BusinessPaymentMethod
  paidAmount?: number
  discount?: number
  date?: string
  time?: string
  note?: string
  lines: { itemId: string; variantId?: string; qty: number; unitPrice: number; discount?: number }[]
}

export function applySaleInvoice(draft: BusinessVaultData, input: CreateSaleInput): BusinessSaleInvoice {
  if (!input.lines || input.lines.length === 0) {
    throw new Error('أضف صنفاً واحداً على الأقل إلى الفاتورة.')
  }
  const warehouse = draft.warehouses.find((w) => w.id === input.warehouseId && !w.archived)
  if (!warehouse) throw new Error('المستودع غير موجود أو مؤرشف.')

  const cashbox = input.cashboxId
    ? draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
    : draft.cashboxes.find((c) => c.isDefault && !c.archived) ?? draft.cashboxes.find((c) => !c.archived)

  // Validate availability across aggregated item quantities BEFORE mutating any stock!
  const requestedByItem = new Map<string, number>()
  for (const line of input.lines) {
    const qty = roundQty(line.qty)
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('الكمية في الفاتورة يجب أن تكون أكبر من صفر.')
    const key = `${line.itemId}::${line.variantId ?? 'base'}`
    requestedByItem.set(key, roundQty((requestedByItem.get(key) ?? 0) + qty))
  }
  for (const [key, totalReq] of requestedByItem.entries()) {
    const [itemId, variantRaw] = key.split('::')
    const variantId = variantRaw === 'base' ? undefined : variantRaw
    const item = draft.items.find((i) => i.id === itemId)
    if (!item) throw new Error('أحد الأصناف المحددة غير موجود.')
    const avail = getItemAvailableQty(draft, item.id, warehouse.id, variantId)
    if (totalReq > avail) {
      throw new Error(
        `الكمية المتاحة من «${item.name}» في ${warehouse.name} هي ${avail} فقط ولا تكفي لبيع ${totalReq}. المخزون السالب ممنوع.`,
      )
    }
  }

  const currency = draft.settings.baseCurrency
  const date = input.date || isoToday()
  const time = input.time || localTime()
  const invoiceNumber = `${draft.settings.invoice.prefix || 'INV'}-${String(draft.settings.invoice.nextNumber || 1).padStart(4, '0')}`
  const invoiceId = genId()

  // Pre-build lines & totals and validate payment/credit limit/cashbox BEFORE mutating any stock!
  const builtLines: BusinessSaleLine[] = input.lines.map((raw) => {
    const item = draft.items.find((i) => i.id === raw.itemId)!
    const balance = getStockBalanceRecord(draft, item.id, warehouse.id, raw.variantId)
    const unitCost = roundMoney(balance?.avgCost ?? item.defaultCost ?? 0)
    const qty = roundQty(raw.qty)
    const unitPrice = Math.max(0, roundMoney(raw.unitPrice))
    const lineDiscount = Math.max(0, roundMoney(raw.discount ?? 0))
    const lineTotal = Math.max(0, roundMoney(qty * unitPrice - lineDiscount))
    return {
      itemId: item.id,
      itemName: item.name,
      code: item.code,
      variantId: raw.variantId,
      qty,
      unitPrice,
      unitCost,
      discount: lineDiscount,
      lineTotal,
    }
  })

  const totals = calculateSaleTotals({
    lines: builtLines,
    discount: input.discount,
    taxEnabled: draft.settings.tax.enabled,
    taxRate: draft.settings.tax.defaultRate,
    taxInclusive: draft.settings.tax.inclusive,
  })

  let paidAmount = 0
  if (input.paymentMethod === 'cash') {
    paidAmount = totals.total
  } else if (input.paymentMethod === 'credit') {
    paidAmount = 0
  } else {
    const requestedPaid = roundMoney(Number(input.paidAmount) || 0)
    if (requestedPaid < 0 || requestedPaid > totals.total) {
      throw new Error('المبلغ المدفوع يجب أن يكون بين 0 وإجمالي الفاتورة.')
    }
    paidAmount = requestedPaid
  }
  const remainingAmount = roundMoney(Math.max(0, totals.total - paidAmount))

  const party = input.partyId ? draft.parties.find((p) => p.id === input.partyId) : undefined

  if (party && remainingAmount > 0 && party.creditLimit > 0) {
    const currentBal = draft.partyLedgerEntries
      .filter((e) => e.partyId === party.id)
      .reduce((s, e) => s + (e.debit || 0) - (e.credit || 0), 0)
    const nextBal = roundMoney(currentBal + remainingAmount)
    if (nextBal > party.creditLimit) {
      if (draft.settings.creditPolicy === 'block') {
        throw new Error(
          `تجاوز الحد الائتماني للعميل «${party.name}» (الحد ${party.creditLimit}، الرصيد بعد الفاتورة ${nextBal}). سياسة المنشأة تمنع البيع الآجل.`,
        )
      }
      if (!input.allowCreditOverride) {
        throw new Error(
          `CREDIT_LIMIT_EXCEEDED: سيتجاوز رصيد العميل «${party.name}» الحد الائتماني (${nextBal} من أصل ${party.creditLimit}).`,
        )
      }
    }
  }

  if (paidAmount > 0 && !cashbox) {
    throw new Error('لا يوجد صندوق نشط لتحصيل المبلغ النقدي.')
  }

  for (const line of builtLines) {
    applyStockMovement(draft, {
      type: 'sale_out',
      itemId: line.itemId,
      warehouseId: warehouse.id,
      variantId: line.variantId,
      qty: line.qty,
      date,
      reference: invoiceNumber,
      note: (party?.name || input.customerName?.trim())
        ? `بيع للعميل ${party?.name || input.customerName?.trim()}`
        : `فاتورة مبيعات ${invoiceNumber}`,
    })
  }

  if (paidAmount > 0 && cashbox) {
    const cashMove: BusinessCashMovement = {
      id: genId(),
      reference: `RCP-${invoiceNumber}`,
      date,
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      direction: 'in',
      category: 'تحصيل مبيعات',
      amount: paidAmount,
      currency,
      invoiceId,
      note: (party?.name || input.customerName?.trim()) ? `فاتورة ${invoiceNumber} · ${party?.name || input.customerName?.trim()}` : `فاتورة ${invoiceNumber}`,
      createdAt: new Date().toISOString(),
    }
    draft.cashMovements.unshift(cashMove)
  }

  if (party) {
    draft.partyLedgerEntries.push({
      id: genId(),
      reference: invoiceNumber,
      date,
      partyId: party.id,
      partyName: party.name,
      kind: 'sale',
      debit: totals.total,
      credit: 0,
      currency,
      invoiceId,
      note: `فاتورة مبيعات ${invoiceNumber}`,
      createdAt: new Date().toISOString(),
    })
    if (paidAmount > 0) {
      draft.partyLedgerEntries.push({
        id: genId(),
        reference: `RCP-${invoiceNumber}`,
        date,
        partyId: party.id,
        partyName: party.name,
        kind: 'receipt',
        debit: 0,
        credit: paidAmount,
        currency,
        invoiceId,
        note: `دفعة على فاتورة ${invoiceNumber}`,
        createdAt: new Date().toISOString(),
      })
    }
  }

  const invoice: BusinessSaleInvoice = {
    id: invoiceId,
    number: invoiceNumber,
    kind: 'sale',
    date,
    time,
    warehouseId: warehouse.id,
    warehouseName: warehouse.name,
    cashboxId: paidAmount > 0 ? cashbox?.id : undefined,
    cashboxName: paidAmount > 0 ? cashbox?.name : undefined,
    partyId: party?.id,
    customerName: party?.name ?? ((input.customerName ?? '').trim() || 'عميل نقدي'),
    customerPhone: party?.phone ?? (input.customerPhone ?? '').trim(),
    priceTierId: input.priceTierId,
    currency,
    exchangeRateToBase: 1,
    paymentMethod: input.paymentMethod,
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxRate: draft.settings.tax.enabled ? draft.settings.tax.defaultRate : 0,
    taxAmount: totals.taxAmount,
    taxInclusive: draft.settings.tax.inclusive,
    total: totals.total,
    paidAmount,
    remainingAmount,
    cogsTotal: totals.cogsTotal,
    grossProfit: totals.grossProfit,
    status: 'posted',
    note: (input.note ?? '').trim(),
    lines: builtLines,
    createdAt: new Date().toISOString(),
  }

  draft.invoices.unshift(invoice)
  draft.settings.invoice.nextNumber = (draft.settings.invoice.nextNumber || 1) + 1
  draft.activityLog.unshift(
    createBusinessActivity(
      'إصدار فاتورة مبيعات',
      'sales',
      `${invoice.number} · ${invoice.customerName} · ${invoice.total} ${currency} (${PAYMENT_METHOD_LABELS[invoice.paymentMethod]})`,
      invoice.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return invoice
}

export function getReturnedQtyForLine(data: BusinessVaultData, invoiceId: string, itemId: string, variantId?: string): number {
  return roundQty(
    data.invoices
      .filter((inv) => inv.kind === 'sale_return' && inv.relatedInvoiceId === invoiceId)
      .flatMap((inv) => inv.lines)
      .filter((line) => line.itemId === itemId && (line.variantId ?? '') === (variantId ?? ''))
      .reduce((sum, line) => sum + line.qty, 0),
  )
}

export function applySaleReturn(
  draft: BusinessVaultData,
  input: {
    originalInvoiceId: string
    cashboxId?: string
    date?: string
    note?: string
    items: { itemId: string; variantId?: string; qty: number }[]
  },
): BusinessSaleInvoice {
  const original = draft.invoices.find((inv) => inv.id === input.originalInvoiceId && inv.kind === 'sale')
  if (!original) throw new Error('الفاتورة الأصلية غير موجودة.')

  const returnItems = input.items.filter((i) => Number.isFinite(i.qty) && i.qty > 0)
  if (returnItems.length === 0) throw new Error('اختر صنفاً واحداً على الأقل بكمية مرتجعة أكبر من صفر.')

  const date = input.date || isoToday()
  const returnNumber = `RET-${String(draft.invoices.filter((i) => i.kind === 'sale_return').length + 1).padStart(4, '0')}`
  const returnId = genId()

  const builtLines: BusinessSaleLine[] = []
  for (const entry of returnItems) {
    const qty = roundQty(entry.qty)
    const origLine = original.lines.find(
      (l) => l.itemId === entry.itemId && (l.variantId ?? '') === (entry.variantId ?? ''),
    )
    if (!origLine) throw new Error('أحد الأصناف غير موجود في الفاتورة الأصلية.')
    const alreadyReturned = getReturnedQtyForLine(draft, original.id, entry.itemId, entry.variantId)
    const maxReturnable = roundQty(origLine.qty - alreadyReturned)
    if (qty > maxReturnable) {
      throw new Error(`لا يمكن إرجاع ${qty} من «${origLine.itemName}»؛ المتاح للإرجاع فقط ${maxReturnable}.`)
    }
    const perUnitNet = origLine.qty > 0 ? roundMoney(origLine.lineTotal / origLine.qty) : origLine.unitPrice
    const lineTotal = roundMoney(qty * perUnitNet)

    applyStockMovement(draft, {
      type: 'return_in',
      itemId: origLine.itemId,
      warehouseId: original.warehouseId,
      variantId: origLine.variantId,
      qty,
      unitCost: origLine.unitCost,
      date,
      reference: returnNumber,
      note: `مرتجع من فاتورة ${original.number}`,
    })

    builtLines.push({
      itemId: origLine.itemId,
      itemName: origLine.itemName,
      code: origLine.code,
      variantId: origLine.variantId,
      qty,
      unitPrice: perUnitNet,
      unitCost: origLine.unitCost,
      discount: 0,
      lineTotal,
    })
  }

  const ratioTaxRate = original.taxRate || 0
  const subtotal = roundMoney(builtLines.reduce((sum, l) => sum + l.lineTotal, 0))
  const cogsTotal = roundMoney(builtLines.reduce((sum, l) => sum + l.qty * l.unitCost, 0))
  const taxAmount = ratioTaxRate > 0
    ? (original.taxInclusive
        ? roundMoney(subtotal - subtotal / (1 + ratioTaxRate / 100))
        : roundMoney(subtotal * (ratioTaxRate / 100)))
    : 0
  const total = original.taxInclusive ? subtotal : roundMoney(subtotal + taxAmount)
  const revenueExTax = original.taxInclusive ? roundMoney(subtotal - taxAmount) : subtotal
  const grossProfit = roundMoney(revenueExTax - cogsTotal)

  const cashbox = input.cashboxId
    ? draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
    : (original.cashboxId ? draft.cashboxes.find((c) => c.id === original.cashboxId && !c.archived) : undefined)
      ?? draft.cashboxes.find((c) => c.isDefault && !c.archived)

  const refundAmount = original.paidAmount > 0 ? Math.min(total, original.paidAmount) : 0
  if (refundAmount > 0 && cashbox) {
    draft.cashMovements.unshift({
      id: genId(),
      reference: `PAY-${returnNumber}`,
      date,
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      direction: 'out',
      category: 'مرتجع مبيعات',
      amount: refundAmount,
      currency: original.currency,
      invoiceId: returnId,
      note: `مرتجع فاتورة ${original.number}`,
      createdAt: new Date().toISOString(),
    })
  }

  if (original.partyId) {
    draft.partyLedgerEntries.push({
      id: genId(),
      reference: returnNumber,
      date,
      partyId: original.partyId,
      partyName: original.customerName,
      kind: 'sale_return',
      debit: 0,
      credit: total,
      currency: original.currency,
      invoiceId: returnId,
      note: `مرتجع مبيعات من ${original.number}`,
      createdAt: new Date().toISOString(),
    })
    if (refundAmount > 0) {
      draft.partyLedgerEntries.push({
        id: genId(),
        reference: `PAY-${returnNumber}`,
        date,
        partyId: original.partyId,
        partyName: original.customerName,
        kind: 'payment',
        debit: refundAmount,
        credit: 0,
        currency: original.currency,
        invoiceId: returnId,
        note: `استرداد نقدي لمرتجع ${original.number}`,
        createdAt: new Date().toISOString(),
      })
    }
  }

  const retInvoice: BusinessSaleInvoice = {
    id: returnId,
    number: returnNumber,
    kind: 'sale_return',
    date,
    time: localTime(),
    warehouseId: original.warehouseId,
    warehouseName: original.warehouseName,
    cashboxId: refundAmount > 0 ? cashbox?.id : undefined,
    cashboxName: refundAmount > 0 ? cashbox?.name : undefined,
    partyId: original.partyId,
    customerName: original.customerName,
    customerPhone: original.customerPhone,
    priceTierId: original.priceTierId,
    currency: original.currency,
    exchangeRateToBase: original.exchangeRateToBase,
    paymentMethod: original.paymentMethod,
    subtotal,
    discount: 0,
    taxRate: ratioTaxRate,
    taxAmount,
    taxInclusive: original.taxInclusive,
    total,
    paidAmount: refundAmount,
    remainingAmount: roundMoney(Math.max(0, total - refundAmount)),
    cogsTotal,
    grossProfit,
    status: 'posted',
    relatedInvoiceId: original.id,
    note: (input.note ?? '').trim() || `مرتجع من ${original.number}`,
    lines: builtLines,
    createdAt: new Date().toISOString(),
  }

  draft.invoices.unshift(retInvoice)

  // Check if entire original invoice is now returned
  const allReturned = original.lines.every(
    (line) => getReturnedQtyForLine(draft, original.id, line.itemId, line.variantId) >= line.qty,
  )
  if (allReturned) {
    original.status = 'returned'
  }

  draft.activityLog.unshift(
    createBusinessActivity(
      'تسجيل مرتجع مبيعات',
      'sales',
      `${returnNumber} على فاتورة ${original.number} بقيمة ${total} ${original.currency}`,
      returnId,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return retInvoice
}

export interface SalesSummary {
  salesCount: number
  returnsCount: number
  grossSales: number
  returnsTotal: number
  netSales: number
  collectedCash: number
  creditOutstanding: number
  netCogs: number
  netProfit: number
}

export function getSalesSummary(data: BusinessVaultData, dateFrom?: string, dateTo?: string): SalesSummary {
  const inRange = (date: string) => (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo)
  const sales = data.invoices.filter((i) => i.kind === 'sale' && inRange(i.date))
  const returns = data.invoices.filter((i) => i.kind === 'sale_return' && inRange(i.date))

  const grossSales = roundMoney(sales.reduce((s, i) => s + i.total, 0))
  const returnsTotal = roundMoney(returns.reduce((s, i) => s + i.total, 0))
  const collectedCash = roundMoney(
    sales.reduce((s, i) => s + i.paidAmount, 0) - returns.reduce((s, i) => s + i.paidAmount, 0),
  )
  const creditOutstanding = roundMoney(
    Math.max(0, sales.reduce((s, i) => s + i.remainingAmount, 0) - returns.reduce((s, i) => s + i.remainingAmount, 0)),
  )
  const netCogs = roundMoney(
    sales.reduce((s, i) => s + i.cogsTotal, 0) - returns.reduce((s, i) => s + i.cogsTotal, 0),
  )
  const netProfit = roundMoney(
    sales.reduce((s, i) => s + i.grossProfit, 0) - returns.reduce((s, i) => s + i.grossProfit, 0),
  )

  return {
    salesCount: sales.length,
    returnsCount: returns.length,
    grossSales,
    returnsTotal,
    netSales: roundMoney(grossSales - returnsTotal),
    collectedCash,
    creditOutstanding,
    netCogs,
    netProfit,
  }
}
