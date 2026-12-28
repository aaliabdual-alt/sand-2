import {
  createBusinessActivity,
  type BusinessItem,
  type BusinessStockBalance,
  type BusinessStockMovement,
  type BusinessStockMovementType,
  type BusinessStockTransfer,
  type BusinessStocktake,
  type BusinessStocktakeLine,
  type BusinessVaultData,
} from './business-types'

function roundQty(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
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

function stockKey(itemId: string, warehouseId: string, variantId?: string) {
  return `${itemId}::${warehouseId}::${variantId ?? 'base'}`
}

export const MOVEMENT_TYPE_LABELS: Record<BusinessStockMovementType, string> = {
  opening: 'رصيد افتتاحي',
  purchase_in: 'توريد / شراء',
  sale_out: 'صرف / بيع',
  return_in: 'مرتجع وارد',
  return_out: 'مرتجع صادر',
  transfer_out: 'تحويل صادر',
  transfer_in: 'تحويل وارد',
  adjustment_in: 'تسوية زيادة',
  adjustment_out: 'تسوية نقص',
}

export function isIncomingMovement(type: BusinessStockMovementType): boolean {
  return type === 'opening' || type === 'purchase_in' || type === 'return_in' || type === 'transfer_in' || type === 'adjustment_in'
}

export function computeWeightedAverageCost(
  currentQty: number,
  currentAvgCost: number,
  incomingQty: number,
  incomingUnitCost: number,
): number {
  const safeCurrentQty = Math.max(0, roundQty(currentQty))
  const safeIncomingQty = Math.max(0, roundQty(incomingQty))
  const totalQty = safeCurrentQty + safeIncomingQty
  if (totalQty <= 0) return roundMoney(Math.max(0, incomingUnitCost))
  if (safeCurrentQty === 0) return roundMoney(Math.max(0, incomingUnitCost))
  const weighted = (safeCurrentQty * Math.max(0, currentAvgCost) + safeIncomingQty * Math.max(0, incomingUnitCost)) / totalQty
  return roundMoney(weighted)
}

export function getStockBalanceRecord(
  data: BusinessVaultData,
  itemId: string,
  warehouseId: string,
  variantId?: string,
): BusinessStockBalance | undefined {
  const key = stockKey(itemId, warehouseId, variantId)
  return data.stockBalances.find((row) => stockKey(row.itemId, row.warehouseId, row.variantId) === key)
}

export function getItemTotalQty(data: BusinessVaultData, itemId: string, warehouseId?: string): number {
  return roundQty(
    data.stockBalances
      .filter((row) => row.itemId === itemId && (!warehouseId || row.warehouseId === warehouseId))
      .reduce((sum, row) => sum + row.qtyOnHand, 0),
  )
}

export function getItemAvailableQty(data: BusinessVaultData, itemId: string, warehouseId: string, variantId?: string): number {
  const row = getStockBalanceRecord(data, itemId, warehouseId, variantId)
  if (!row) return 0
  return roundQty(Math.max(0, row.qtyOnHand - row.qtyReserved))
}

function ensureStockBalanceRecord(
  draft: BusinessVaultData,
  item: BusinessItem,
  warehouseId: string,
  variantId?: string,
): BusinessStockBalance {
  const existing = getStockBalanceRecord(draft, item.id, warehouseId, variantId)
  if (existing) return existing
  const created: BusinessStockBalance = {
    id: genId(),
    itemId: item.id,
    variantId,
    warehouseId,
    qtyOnHand: 0,
    qtyReserved: 0,
    avgCost: roundMoney(item.defaultCost || 0),
    batches: [],
    updatedAt: new Date().toISOString(),
  }
  draft.stockBalances.push(created)
  return created
}

export interface StockMovementInput {
  type: BusinessStockMovementType
  itemId: string
  warehouseId: string
  variantId?: string
  qty: number
  unitCost?: number
  date?: string
  batchNumber?: string
  expiryDate?: string
  note?: string
  relatedWarehouseId?: string
  reference?: string
}

export function applyStockMovement(draft: BusinessVaultData, input: StockMovementInput): BusinessStockMovement {
  const qty = roundQty(Number(input.qty))
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('يجب أن تكون الكمية أكبر من صفر.')
  }
  const item = draft.items.find((row) => row.id === input.itemId)
  if (!item) throw new Error('الصنف غير موجود.')
  const warehouse = draft.warehouses.find((row) => row.id === input.warehouseId && !row.archived)
  if (!warehouse) throw new Error('المستودع غير موجود أو مؤرشف.')

  const balance = ensureStockBalanceRecord(draft, item, warehouse.id, input.variantId)
  const incoming = isIncomingMovement(input.type)
  const qtyBefore = roundQty(balance.qtyOnHand)
  const nowIso = new Date().toISOString()

  let unitCost = roundMoney(balance.avgCost)
  let qtyAfter = qtyBefore
  let avgCostAfter = balance.avgCost

  if (incoming) {
    unitCost = roundMoney(
      input.unitCost !== undefined && Number.isFinite(input.unitCost) && input.unitCost >= 0
        ? input.unitCost
        : balance.avgCost || item.defaultCost || 0,
    )
    avgCostAfter = computeWeightedAverageCost(qtyBefore, balance.avgCost, qty, unitCost)
    qtyAfter = roundQty(qtyBefore + qty)
    balance.qtyOnHand = qtyAfter
    balance.avgCost = avgCostAfter
    if (input.batchNumber?.trim() || input.expiryDate?.trim()) {
      const bNum = input.batchNumber?.trim() || `B-${draft.stockMovements.length + 1}`
      const exp = input.expiryDate?.trim() || ''
      const existingBatch = balance.batches.find((b) => b.batchNumber === bNum && b.expiryDate === exp)
      if (existingBatch) {
        existingBatch.qty = roundQty(existingBatch.qty + qty)
        existingBatch.unitCost = unitCost
      } else {
        balance.batches.push({ id: genId(), batchNumber: bNum, expiryDate: exp, qty, unitCost })
      }
    }
  } else {
    // STRICT NO-NEGATIVE-STOCK RULE
    const available = roundQty(qtyBefore - balance.qtyReserved)
    if (qty > available) {
      throw new Error(
        `لا يمكن صرف ${qty} من «${item.name}» في ${warehouse.name}؛ الكمية المتاحة فقط ${available}. المخزون السالب ممنوع.`,
      )
    }
    qtyAfter = roundQty(qtyBefore - qty)
    if (qtyAfter < 0) {
      throw new Error(`عملية مرفوضة: الرصيد سيصبح سالباً للصنف «${item.name}».`)
    }
    balance.qtyOnHand = qtyAfter
    // Deduct FIFO from batches if tracked
    if (balance.batches.length > 0) {
      let remaining = qty
      const sorted = [...balance.batches].sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'))
      for (const batch of sorted) {
        if (remaining <= 0) break
        const take = Math.min(batch.qty, remaining)
        batch.qty = roundQty(batch.qty - take)
        remaining = roundQty(remaining - take)
      }
      balance.batches = sorted.filter((b) => b.qty > 0)
    }
  }

  balance.updatedAt = nowIso
  const refPrefix =
    input.type === 'opening' ? 'OP'
    : input.type === 'transfer_out' || input.type === 'transfer_in' ? 'TR'
    : input.type === 'adjustment_in' || input.type === 'adjustment_out' ? 'ADJ'
    : 'MOV'

  const movement: BusinessStockMovement = {
    id: genId(),
    reference: input.reference || `${refPrefix}-${String(draft.stockMovements.length + 1).padStart(4, '0')}`,
    type: input.type,
    date: input.date || isoToday(),
    itemId: item.id,
    itemName: item.name,
    variantId: input.variantId,
    warehouseId: warehouse.id,
    warehouseName: warehouse.name,
    relatedWarehouseId: input.relatedWarehouseId,
    qtyChange: incoming ? qty : -qty,
    qtyBefore,
    qtyAfter,
    unitCost,
    avgCostAfter,
    totalCost: roundMoney(qty * unitCost),
    batchNumber: input.batchNumber?.trim() || undefined,
    expiryDate: input.expiryDate?.trim() || undefined,
    note: (input.note ?? '').trim(),
    createdAt: nowIso,
  }

  // Immutable ledger append (newest kept at front or chronological — append to end, sort in UI)
  draft.stockMovements.push(movement)
  return movement
}

export function applyWarehouseTransfer(
  draft: BusinessVaultData,
  input: {
    fromWarehouseId: string
    toWarehouseId: string
    itemId: string
    variantId?: string
    qty: number
    date?: string
    note?: string
  },
): BusinessStockTransfer {
  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new Error('يجب اختيار مستودع مصدر ومستودع وجهة مختلفين.')
  }
  const qty = roundQty(Number(input.qty))
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('كمية التحويل يجب أن تكون أكبر من صفر.')
  }
  const fromWh = draft.warehouses.find((w) => w.id === input.fromWarehouseId && !w.archived)
  const toWh = draft.warehouses.find((w) => w.id === input.toWarehouseId && !w.archived)
  if (!fromWh || !toWh) throw new Error('أحد المستودعات المحددة غير صالح أو مؤرشف.')
  const item = draft.items.find((i) => i.id === input.itemId)
  if (!item) throw new Error('الصنف غير موجود.')

  const sourceAvailable = getItemAvailableQty(draft, item.id, fromWh.id, input.variantId)
  if (qty > sourceAvailable) {
    throw new Error(
      `الكمية المتاحة من «${item.name}» في ${fromWh.name} هي ${sourceAvailable} فقط. لا يمكن تحويل ${qty}.`,
    )
  }

  const ref = `TRF-${String(draft.transfers.length + 1).padStart(4, '0')}`
  const date = input.date || isoToday()
  const outMove = applyStockMovement(draft, {
    type: 'transfer_out',
    itemId: item.id,
    warehouseId: fromWh.id,
    variantId: input.variantId,
    qty,
    date,
    relatedWarehouseId: toWh.id,
    reference: `${ref}-OUT`,
    note: input.note || `تحويل إلى ${toWh.name}`,
  })
  // Incoming into destination preserves source weighted average cost and recomputes destination avgCost!
  applyStockMovement(draft, {
    type: 'transfer_in',
    itemId: item.id,
    warehouseId: toWh.id,
    variantId: input.variantId,
    qty,
    unitCost: outMove.unitCost,
    date,
    relatedWarehouseId: fromWh.id,
    reference: `${ref}-IN`,
    note: input.note || `تحويل من ${fromWh.name}`,
  })

  const transfer: BusinessStockTransfer = {
    id: genId(),
    reference: ref,
    date,
    fromWarehouseId: fromWh.id,
    fromWarehouseName: fromWh.name,
    toWarehouseId: toWh.id,
    toWarehouseName: toWh.name,
    itemId: item.id,
    itemName: item.name,
    variantId: input.variantId,
    qty,
    unitCost: outMove.unitCost,
    note: (input.note ?? '').trim(),
    createdAt: new Date().toISOString(),
  }
  draft.transfers.unshift(transfer)
  draft.activityLog.unshift(
    createBusinessActivity(
      'تحويل بين مستودعات',
      'inventory',
      `${item.name} (${qty}) من ${fromWh.name} إلى ${toWh.name}`,
      transfer.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return transfer
}

export function applyStocktake(
  draft: BusinessVaultData,
  input: {
    warehouseId: string
    date?: string
    note?: string
    counts: { itemId: string; variantId?: string; countedQty: number }[]
  },
): BusinessStocktake {
  const warehouse = draft.warehouses.find((w) => w.id === input.warehouseId && !w.archived)
  if (!warehouse) throw new Error('المستودع غير موجود أو مؤرشف.')

  const lines: BusinessStocktakeLine[] = []
  let totalVarianceValue = 0
  const date = input.date || isoToday()
  const ref = `STK-${String(draft.stocktakes.length + 1).padStart(4, '0')}`

  for (const entry of input.counts) {
    const countedQty = roundQty(Number(entry.countedQty))
    if (!Number.isFinite(countedQty) || countedQty < 0) {
      throw new Error('الكمية الفعلية في الجرد لا يمكن أن تكون سالبة.')
    }
    const item = draft.items.find((i) => i.id === entry.itemId)
    if (!item) continue
    const balance = getStockBalanceRecord(draft, item.id, warehouse.id, entry.variantId)
    const systemQty = roundQty(balance?.qtyOnHand ?? 0)
    const unitCost = roundMoney(balance?.avgCost ?? item.defaultCost ?? 0)
    const diffQty = roundQty(countedQty - systemQty)
    if (diffQty === 0) continue

    const diffValue = roundMoney(diffQty * unitCost)
    totalVarianceValue = roundMoney(totalVarianceValue + diffValue)
    applyStockMovement(draft, {
      type: diffQty > 0 ? 'adjustment_in' : 'adjustment_out',
      itemId: item.id,
      warehouseId: warehouse.id,
      variantId: entry.variantId,
      qty: Math.abs(diffQty),
      unitCost,
      date,
      reference: ref,
      note: input.note || `تسوية جرد فعلي (${systemQty} ← ${countedQty})`,
    })
    lines.push({
      itemId: item.id,
      itemName: item.name,
      variantId: entry.variantId,
      systemQty,
      countedQty,
      diffQty,
      unitCost,
      diffValue,
    })
  }

  if (lines.length === 0) {
    throw new Error('لا توجد فروقات جرد لتسويتها؛ جميع الكميات مطابقة للنظام.')
  }

  const stocktake: BusinessStocktake = {
    id: genId(),
    reference: ref,
    date,
    warehouseId: warehouse.id,
    warehouseName: warehouse.name,
    status: 'posted',
    lines,
    totalVarianceValue,
    note: (input.note ?? '').trim(),
    createdAt: new Date().toISOString(),
  }
  draft.stocktakes.unshift(stocktake)
  draft.activityLog.unshift(
    createBusinessActivity(
      'اعتماد جرد وتسوية مخزنية',
      'inventory',
      `${warehouse.name} · ${lines.length} صنف معدّل · فرق قيمة ${totalVarianceValue} ${draft.settings.baseCurrency}`,
      stocktake.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return stocktake
}

export interface InventoryValuationSummary {
  totalItems: number
  totalUnits: number
  totalCostValue: number
  totalRetailValue: number
  lowStockCount: number
  outOfStockCount: number
  expiringSoonCount: number
  expiringBatches: {
    itemId: string
    itemName: string
    warehouseName: string
    batchNumber: string
    expiryDate: string
    qty: number
    daysLeft: number
  }[]
}

export function getInventoryValuation(
  data: BusinessVaultData,
  warehouseId?: string,
  referenceDate = isoToday(),
): InventoryValuationSummary {
  const activeItems = data.items.filter((item) => !item.archived)
  const warehouseNameById = new Map(data.warehouses.map((w) => [w.id, w.name]))
  const refMs = Date.parse(`${referenceDate}T00:00:00Z`)

  let totalUnits = 0
  let totalCostValue = 0
  let totalRetailValue = 0
  let lowStockCount = 0
  let outOfStockCount = 0
  const expiringBatches: InventoryValuationSummary['expiringBatches'] = []

  for (const item of activeItems) {
    const balances = data.stockBalances.filter(
      (b) => b.itemId === item.id && (!warehouseId || b.warehouseId === warehouseId),
    )
    const itemQty = roundQty(balances.reduce((sum, b) => sum + b.qtyOnHand, 0))
    const itemCostVal = roundMoney(balances.reduce((sum, b) => sum + b.qtyOnHand * b.avgCost, 0))

    totalUnits = roundQty(totalUnits + itemQty)
    totalCostValue = roundMoney(totalCostValue + itemCostVal)
    totalRetailValue = roundMoney(totalRetailValue + itemQty * (item.prices.retail || 0))

    if (itemQty <= 0) {
      outOfStockCount += 1
    } else if (item.reorderPoint > 0 && itemQty <= item.reorderPoint) {
      lowStockCount += 1
    }

    for (const bal of balances) {
      for (const batch of bal.batches ?? []) {
        if (!batch.expiryDate || batch.qty <= 0) continue
        const expMs = Date.parse(`${batch.expiryDate}T00:00:00Z`)
        if (!Number.isFinite(expMs)) continue
        const daysLeft = Math.floor((expMs - refMs) / 86_400_000)
        if (daysLeft <= 30) {
          expiringBatches.push({
            itemId: item.id,
            itemName: item.name,
            warehouseName: warehouseNameById.get(bal.warehouseId) ?? 'مستودع',
            batchNumber: batch.batchNumber,
            expiryDate: batch.expiryDate,
            qty: batch.qty,
            daysLeft,
          })
        }
      }
    }
  }

  expiringBatches.sort((a, b) => a.daysLeft - b.daysLeft)

  return {
    totalItems: activeItems.length,
    totalUnits,
    totalCostValue,
    totalRetailValue,
    lowStockCount,
    outOfStockCount,
    expiringSoonCount: expiringBatches.length,
    expiringBatches,
  }
}
