import { applyStockMovement, getItemAvailableQty, getStockBalanceRecord } from './business-inventory'
import { calculateSaleTotals, getReturnedQtyForLine } from './business-sales'
import {
  createBusinessActivity,
  type BusinessParty,
  type BusinessPartyLedgerEntry,
  type BusinessPartyLedgerKind,
  type BusinessPartyRole,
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

export const PARTY_ROLE_LABELS: Record<BusinessPartyRole, string> = {
  customer: 'عميل',
  supplier: 'مورد',
  both: 'عميل ومورد (مزدوج)',
}

export const LEDGER_KIND_LABELS: Record<BusinessPartyLedgerKind, string> = {
  opening: 'رصيد افتتاحي',
  sale: 'فاتورة مبيعات',
  sale_return: 'مرتجع مبيعات',
  purchase: 'فاتورة مشتريات',
  purchase_return: 'مرتجع مشتريات',
  receipt: 'سند قبض',
  payment: 'سند صرف',
  adjustment: 'تسوية رصيد',
}

export interface PartyBalanceSummary {
  totalDebit: number
  totalCredit: number
  /** Positive = party owes us (receivable). Negative = we owe party (payable). */
  netBalance: number
}

export function getPartyBalance(data: BusinessVaultData, partyId: string): PartyBalanceSummary {
  let totalDebit = 0
  let totalCredit = 0
  for (const entry of data.partyLedgerEntries) {
    if (entry.partyId !== partyId) continue
    totalDebit = roundMoney(totalDebit + (entry.debit || 0))
    totalCredit = roundMoney(totalCredit + (entry.credit || 0))
  }
  return {
    totalDebit,
    totalCredit,
    netBalance: roundMoney(totalDebit - totalCredit),
  }
}

export function getAllPartiesTotals(data: BusinessVaultData): {
  totalReceivable: number
  totalPayable: number
  netPosition: number
} {
  let totalReceivable = 0
  let totalPayable = 0
  for (const party of data.parties) {
    if (party.archived) continue
    const bal = getPartyBalance(data, party.id).netBalance
    if (bal > 0) totalReceivable = roundMoney(totalReceivable + bal)
    else if (bal < 0) totalPayable = roundMoney(totalPayable + Math.abs(bal))
  }
  return {
    totalReceivable,
    totalPayable,
    netPosition: roundMoney(totalReceivable - totalPayable),
  }
}

export function appendPartyLedger(
  draft: BusinessVaultData,
  entry: Omit<BusinessPartyLedgerEntry, 'id' | 'createdAt'>,
): BusinessPartyLedgerEntry {
  const created: BusinessPartyLedgerEntry = {
    ...entry,
    debit: roundMoney(Math.max(0, entry.debit)),
    credit: roundMoney(Math.max(0, entry.credit)),
    id: genId(),
    createdAt: new Date().toISOString(),
  }
  draft.partyLedgerEntries.push(created)
  return created
}

export interface CreditCheckResult {
  exceeded: boolean
  blocked: boolean
  limit: number
  currentBalance: number
  nextBalance: number
  message: string
}

export function checkCustomerCreditLimit(
  data: BusinessVaultData,
  partyId: string | undefined,
  additionalCredit: number,
): CreditCheckResult {
  if (!partyId || additionalCredit <= 0) {
    return { exceeded: false, blocked: false, limit: 0, currentBalance: 0, nextBalance: 0, message: '' }
  }
  const party = data.parties.find((p) => p.id === partyId)
  if (!party || party.creditLimit <= 0) {
    return { exceeded: false, blocked: false, limit: 0, currentBalance: 0, nextBalance: 0, message: '' }
  }
  const currentBalance = getPartyBalance(data, party.id).netBalance
  const nextBalance = roundMoney(currentBalance + additionalCredit)
  if (nextBalance <= party.creditLimit) {
    return { exceeded: false, blocked: false, limit: party.creditLimit, currentBalance, nextBalance, message: '' }
  }
  const blocked = data.settings.creditPolicy === 'block'
  const message = blocked
    ? `تجاوز الحد الائتماني للعميل «${party.name}» (الحد ${party.creditLimit}، الرصيد بعد الفاتورة ${nextBalance}). سياسة المنشأة تمنع البيع الآجل.`
    : `تنبيه: سيتجاوز رصيد العميل «${party.name}» الحد الائتماني (${nextBalance} من أصل ${party.creditLimit}).`
  return {
    exceeded: true,
    blocked,
    limit: party.creditLimit,
    currentBalance,
    nextBalance,
    message,
  }
}

export function upsertBusinessParty(
  draft: BusinessVaultData,
  input: {
    id?: string
    name: string
    phone?: string
    altPhone?: string
    address?: string
    role: BusinessPartyRole
    priceTierId?: BusinessPriceTierId
    creditLimit?: number
    openingBalance?: number
    notes?: string
  },
): BusinessParty {
  const cleanName = input.name.trim()
  if (cleanName.length < 2) throw new Error('أدخل اسم العميل أو المورد (حرفان على الأقل).')
  const now = new Date().toISOString()

  if (input.id) {
    const target = draft.parties.find((p) => p.id === input.id)
    if (!target) throw new Error('الجهة غير موجودة.')
    target.name = cleanName
    target.phone = (input.phone ?? '').trim()
    target.altPhone = (input.altPhone ?? '').trim()
    target.address = (input.address ?? '').trim()
    target.role = input.role
    target.priceTierId = input.priceTierId ?? target.priceTierId
    target.creditLimit = roundMoney(Math.max(0, Number(input.creditLimit) || 0))
    target.notes = (input.notes ?? '').trim()
    target.updatedAt = now
    draft.activityLog.unshift(createBusinessActivity('تعديل جهة', 'party', `${PARTY_ROLE_LABELS[target.role]} · ${target.name}`, target.id))
    draft.activityLog = draft.activityLog.slice(0, 300)
    return target
  }

  const opening = roundMoney(Number(input.openingBalance) || 0)
  const created: BusinessParty = {
    id: genId(),
    code: `PT-${String(draft.parties.length + 1).padStart(4, '0')}`,
    name: cleanName,
    phone: (input.phone ?? '').trim(),
    altPhone: (input.altPhone ?? '').trim(),
    address: (input.address ?? '').trim(),
    role: input.role,
    priceTierId: input.priceTierId ?? 'retail',
    creditLimit: roundMoney(Math.max(0, Number(input.creditLimit) || 0)),
    openingBalance: opening,
    notes: (input.notes ?? '').trim(),
    archived: false,
    createdAt: now,
    updatedAt: now,
  }
  draft.parties.push(created)

  if (opening !== 0) {
    appendPartyLedger(draft, {
      reference: `OP-${created.code}`,
      date: isoToday(),
      partyId: created.id,
      partyName: created.name,
      kind: 'opening',
      debit: opening > 0 ? opening : 0,
      credit: opening < 0 ? Math.abs(opening) : 0,
      currency: draft.settings.baseCurrency,
      note: opening > 0 ? 'رصيد افتتاحي لنا عنده' : 'رصيد افتتاحي علينا له',
    })
  }

  draft.activityLog.unshift(
    createBusinessActivity('إضافة عميل / مورد', 'party', `${created.code} · ${created.name} (${PARTY_ROLE_LABELS[created.role]})`, created.id),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return created
}

export function applyPartyReceiptOrPayment(
  draft: BusinessVaultData,
  input: {
    partyId: string
    cashboxId: string
    kind: 'receipt' | 'payment'
    amount: number
    date?: string
    note?: string
  },
): BusinessPartyLedgerEntry {
  const amount = roundMoney(Number(input.amount) || 0)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('يجب أن يكون المبلغ أكبر من صفر.')
  const party = draft.parties.find((p) => p.id === input.partyId)
  if (!party) throw new Error('العميل أو المورد غير موجود.')
  const cashbox = draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
  if (!cashbox) throw new Error('الصندوق غير موجود أو مؤرشف.')

  const date = input.date || isoToday()
  const currency = draft.settings.baseCurrency
  const refPrefix = input.kind === 'receipt' ? 'RCV' : 'PAY'
  const ref = `${refPrefix}-${String(draft.cashMovements.length + 1).padStart(4, '0')}`
  const isReceipt = input.kind === 'receipt'

  draft.cashMovements.unshift({
    id: genId(),
    reference: ref,
    date,
    cashboxId: cashbox.id,
    cashboxName: cashbox.name,
    direction: isReceipt ? 'in' : 'out',
    category: isReceipt ? 'سند قبض من عميل' : 'سند صرف لمورد',
    amount,
    currency,
    note: input.note?.trim() || `${isReceipt ? 'قبض من' : 'صرف إلى'} ${party.name}`,
    createdAt: new Date().toISOString(),
  })

  // Receipt reduces what party owes us (credit). Payment reduces what we owe party (debit).
  const ledger = appendPartyLedger(draft, {
    reference: ref,
    date,
    partyId: party.id,
    partyName: party.name,
    kind: input.kind,
    debit: isReceipt ? 0 : amount,
    credit: isReceipt ? amount : 0,
    currency,
    note: input.note?.trim() || `${isReceipt ? 'سند قبض' : 'سند صرف'} · ${cashbox.name}`,
  })

  draft.activityLog.unshift(
    createBusinessActivity(
      isReceipt ? 'سند قبض' : 'سند صرف',
      'party',
      `${ref} · ${party.name} · ${amount} ${currency} · ${cashbox.name}`,
      ledger.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return ledger
}

export interface CreatePurchaseInput {
  warehouseId: string
  cashboxId?: string
  partyId?: string
  supplierName?: string
  supplierPhone?: string
  paymentMethod: BusinessPaymentMethod
  paidAmount?: number
  discount?: number
  date?: string
  time?: string
  note?: string
  lines: {
    itemId: string
    variantId?: string
    qty: number
    unitCost: number
    discount?: number
    batchNumber?: string
    expiryDate?: string
  }[]
}

export function applyPurchaseInvoice(draft: BusinessVaultData, input: CreatePurchaseInput): BusinessSaleInvoice {
  if (!input.lines || input.lines.length === 0) {
    throw new Error('أضف صنفاً واحداً على الأقل إلى فاتورة المشتريات.')
  }
  const warehouse = draft.warehouses.find((w) => w.id === input.warehouseId && !w.archived)
  if (!warehouse) throw new Error('المستودع غير موجود أو مؤرشف.')

  const party = input.partyId ? draft.parties.find((p) => p.id === input.partyId) : undefined
  const cashbox = input.cashboxId
    ? draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
    : draft.cashboxes.find((c) => c.isDefault && !c.archived) ?? draft.cashboxes.find((c) => !c.archived)

  const currency = draft.settings.baseCurrency
  const date = input.date || isoToday()
  const time = input.time || localTime()
  const count = draft.invoices.filter((i) => i.kind === 'purchase').length + 1
  const invoiceNumber = `PUR-${String(count).padStart(4, '0')}`
  const invoiceId = genId()

  const builtLines: BusinessSaleLine[] = []
  for (const raw of input.lines) {
    const item = draft.items.find((i) => i.id === raw.itemId)
    if (!item) throw new Error('أحد الأصناف غير موجود.')
    const qty = roundQty(raw.qty)
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('كمية الشراء يجب أن تكون أكبر من صفر.')
    const unitCost = Math.max(0, roundMoney(raw.unitCost))
    const lineDiscount = Math.max(0, roundMoney(raw.discount ?? 0))
    const lineTotal = Math.max(0, roundMoney(qty * unitCost - lineDiscount))
    const effectiveUnitCost = qty > 0 ? roundMoney(lineTotal / qty) : unitCost

    applyStockMovement(draft, {
      type: 'purchase_in',
      itemId: item.id,
      warehouseId: warehouse.id,
      variantId: raw.variantId,
      qty,
      unitCost: effectiveUnitCost,
      date,
      reference: invoiceNumber,
      batchNumber: raw.batchNumber,
      expiryDate: raw.expiryDate,
      note: party ? `شراء من المورد ${party.name}` : `فاتورة مشتريات ${invoiceNumber}`,
    })

    builtLines.push({
      itemId: item.id,
      itemName: item.name,
      code: item.code,
      variantId: raw.variantId,
      qty,
      unitPrice: unitCost,
      unitCost: effectiveUnitCost,
      discount: lineDiscount,
      lineTotal,
      batchNumber: raw.batchNumber?.trim() || undefined,
      expiryDate: raw.expiryDate?.trim() || undefined,
    })
  }

  const totals = calculateSaleTotals({
    lines: builtLines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice, unitCost: l.unitCost, discount: l.discount })),
    discount: input.discount,
    taxEnabled: draft.settings.tax.enabled,
    taxRate: draft.settings.tax.defaultRate,
    taxInclusive: draft.settings.tax.inclusive,
  })

  let paidAmount = 0
  if (input.paymentMethod === 'cash') paidAmount = totals.total
  else if (input.paymentMethod === 'credit') paidAmount = 0
  else {
    const req = roundMoney(Number(input.paidAmount) || 0)
    if (req < 0 || req > totals.total) throw new Error('المبلغ المدفوع يجب أن يكون بين 0 وإجمالي الفاتورة.')
    paidAmount = req
  }
  const remainingAmount = roundMoney(Math.max(0, totals.total - paidAmount))

  if (paidAmount > 0 && !cashbox) throw new Error('لا يوجد صندوق نشط لصرف قيمة المشتريات.')

  if (paidAmount > 0 && cashbox) {
    draft.cashMovements.unshift({
      id: genId(),
      reference: `PAY-${invoiceNumber}`,
      date,
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      direction: 'out',
      category: 'سداد مشتريات',
      amount: paidAmount,
      currency,
      invoiceId,
      note: party ? `${invoiceNumber} · ${party.name}` : invoiceNumber,
      createdAt: new Date().toISOString(),
    })
  }

  if (party) {
    // Full purchase increases what we owe supplier (credit)
    appendPartyLedger(draft, {
      reference: invoiceNumber,
      date,
      partyId: party.id,
      partyName: party.name,
      kind: 'purchase',
      debit: 0,
      credit: totals.total,
      currency,
      invoiceId,
      note: `فاتورة مشتريات ${invoiceNumber}`,
    })
    if (paidAmount > 0) {
      appendPartyLedger(draft, {
        reference: `PAY-${invoiceNumber}`,
        date,
        partyId: party.id,
        partyName: party.name,
        kind: 'payment',
        debit: paidAmount,
        credit: 0,
        currency,
        invoiceId,
        note: `دفعة على فاتورة ${invoiceNumber}`,
      })
    }
  }

  const invoice: BusinessSaleInvoice = {
    id: invoiceId,
    number: invoiceNumber,
    kind: 'purchase',
    date,
    time,
    warehouseId: warehouse.id,
    warehouseName: warehouse.name,
    cashboxId: paidAmount > 0 ? cashbox?.id : undefined,
    cashboxName: paidAmount > 0 ? cashbox?.name : undefined,
    partyId: party?.id,
    customerName: party?.name ?? ((input.supplierName ?? '').trim() || 'مورد نقدي'),
    customerPhone: party?.phone ?? (input.supplierPhone ?? '').trim(),
    priceTierId: 'wholesale',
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
    cogsTotal: totals.total,
    grossProfit: 0,
    status: 'posted',
    note: (input.note ?? '').trim(),
    lines: builtLines,
    createdAt: new Date().toISOString(),
  }

  draft.invoices.unshift(invoice)
  draft.activityLog.unshift(
    createBusinessActivity('إصدار فاتورة مشتريات', 'purchase', `${invoice.number} · ${invoice.customerName} · ${invoice.total} ${currency}`, invoice.id),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return invoice
}

export function applyPurchaseReturn(
  draft: BusinessVaultData,
  input: {
    originalInvoiceId: string
    cashboxId?: string
    date?: string
    note?: string
    items: { itemId: string; variantId?: string; qty: number }[]
  },
): BusinessSaleInvoice {
  const original = draft.invoices.find((inv) => inv.id === input.originalInvoiceId && inv.kind === 'purchase')
  if (!original) throw new Error('فاتورة المشتريات الأصلية غير موجودة.')
  const returnItems = input.items.filter((i) => Number.isFinite(i.qty) && i.qty > 0)
  if (returnItems.length === 0) throw new Error('اختر صنفاً واحداً على الأقل بكمية مرتجعة أكبر من صفر.')

  const date = input.date || isoToday()
  const returnNumber = `PRET-${String(draft.invoices.filter((i) => i.kind === 'purchase_return').length + 1).padStart(4, '0')}`
  const returnId = genId()

  // Pre-check BOTH returnable qty and current warehouse stock (strict no-negative-stock!)
  for (const entry of returnItems) {
    const qty = roundQty(entry.qty)
    const origLine = original.lines.find((l) => l.itemId === entry.itemId && (l.variantId ?? '') === (entry.variantId ?? ''))
    if (!origLine) throw new Error('أحد الأصناف غير موجود في فاتورة المشتريات الأصلية.')
    const alreadyReturned = roundQty(
      draft.invoices
        .filter((inv) => inv.kind === 'purchase_return' && inv.relatedInvoiceId === original.id)
        .flatMap((inv) => inv.lines)
        .filter((line) => line.itemId === entry.itemId && (line.variantId ?? '') === (entry.variantId ?? ''))
        .reduce((sum, line) => sum + line.qty, 0),
    )
    const maxRet = roundQty(origLine.qty - alreadyReturned)
    if (qty > maxRet) {
      throw new Error(`لا يمكن إرجاع ${qty} من «${origLine.itemName}»؛ المتاح للإرجاع ${maxRet} فقط.`)
    }
    const availStock = getItemAvailableQty(draft, origLine.itemId, original.warehouseId, origLine.variantId)
    if (qty > availStock) {
      throw new Error(`الرصيد الحالي من «${origLine.itemName}» في ${original.warehouseName} هو ${availStock} فقط ولا يكفي لمرتجع المورد.`)
    }
  }

  const builtLines: BusinessSaleLine[] = []
  for (const entry of returnItems) {
    const qty = roundQty(entry.qty)
    const origLine = original.lines.find((l) => l.itemId === entry.itemId && (l.variantId ?? '') === (entry.variantId ?? ''))!
    const perUnitNet = origLine.qty > 0 ? roundMoney(origLine.lineTotal / origLine.qty) : origLine.unitCost
    const lineTotal = roundMoney(qty * perUnitNet)
    const bal = getStockBalanceRecord(draft, origLine.itemId, original.warehouseId, origLine.variantId)

    applyStockMovement(draft, {
      type: 'return_out',
      itemId: origLine.itemId,
      warehouseId: original.warehouseId,
      variantId: origLine.variantId,
      qty,
      date,
      reference: returnNumber,
      note: `مرتجع مشتريات من ${original.number}`,
    })

    builtLines.push({
      itemId: origLine.itemId,
      itemName: origLine.itemName,
      code: origLine.code,
      variantId: origLine.variantId,
      qty,
      unitPrice: perUnitNet,
      unitCost: roundMoney(bal?.avgCost ?? origLine.unitCost),
      discount: 0,
      lineTotal,
    })
  }

  const subtotal = roundMoney(builtLines.reduce((sum, l) => sum + l.lineTotal, 0))
  const taxRate = original.taxRate || 0
  const taxAmount = taxRate > 0
    ? (original.taxInclusive ? roundMoney(subtotal - subtotal / (1 + taxRate / 100)) : roundMoney(subtotal * (taxRate / 100)))
    : 0
  const total = original.taxInclusive ? subtotal : roundMoney(subtotal + taxAmount)

  const cashbox = input.cashboxId
    ? draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
    : (original.cashboxId ? draft.cashboxes.find((c) => c.id === original.cashboxId && !c.archived) : undefined)
      ?? draft.cashboxes.find((c) => c.isDefault && !c.archived)

  const refundAmount = original.paidAmount > 0 ? Math.min(total, original.paidAmount) : 0
  if (refundAmount > 0 && cashbox) {
    draft.cashMovements.unshift({
      id: genId(),
      reference: `RCP-${returnNumber}`,
      date,
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      direction: 'in',
      category: 'استرداد مرتجع مشتريات',
      amount: refundAmount,
      currency: original.currency,
      invoiceId: returnId,
      note: `مرتجع مشتريات ${original.number}`,
      createdAt: new Date().toISOString(),
    })
  }

  if (original.partyId) {
    appendPartyLedger(draft, {
      reference: returnNumber,
      date,
      partyId: original.partyId,
      partyName: original.customerName,
      kind: 'purchase_return',
      debit: total,
      credit: 0,
      currency: original.currency,
      invoiceId: returnId,
      note: `مرتجع مشتريات من ${original.number}`,
    })
    if (refundAmount > 0) {
      appendPartyLedger(draft, {
        reference: `RCP-${returnNumber}`,
        date,
        partyId: original.partyId,
        partyName: original.customerName,
        kind: 'receipt',
        debit: 0,
        credit: refundAmount,
        currency: original.currency,
        invoiceId: returnId,
        note: `استرداد نقدي من مرتجع ${original.number}`,
      })
    }
  }

  const retInvoice: BusinessSaleInvoice = {
    id: returnId,
    number: returnNumber,
    kind: 'purchase_return',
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
    taxRate,
    taxAmount,
    taxInclusive: original.taxInclusive,
    total,
    paidAmount: refundAmount,
    remainingAmount: roundMoney(Math.max(0, total - refundAmount)),
    cogsTotal: total,
    grossProfit: 0,
    status: 'posted',
    relatedInvoiceId: original.id,
    note: (input.note ?? '').trim() || `مرتجع مشتريات من ${original.number}`,
    lines: builtLines,
    createdAt: new Date().toISOString(),
  }

  draft.invoices.unshift(retInvoice)

  const allReturned = original.lines.every((line) => {
    const retQty = draft.invoices
      .filter((inv) => inv.kind === 'purchase_return' && inv.relatedInvoiceId === original.id)
      .flatMap((inv) => inv.lines)
      .filter((l) => l.itemId === line.itemId && (l.variantId ?? '') === (line.variantId ?? ''))
      .reduce((s, l) => s + l.qty, 0)
    return retQty >= line.qty
  })
  if (allReturned) original.status = 'returned'

  draft.activityLog.unshift(
    createBusinessActivity('تسجيل مرتجع مشتريات', 'purchase', `${returnNumber} على ${original.number} بقيمة ${total} ${original.currency}`, returnId),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return retInvoice
}

// Re-export so callers can inspect returnable qty cleanly
export { getReturnedQtyForLine }
